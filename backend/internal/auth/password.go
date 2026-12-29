package auth

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
	"net/netip"
	"strings"
	"sync"
	"unicode/utf8"

	"golang.org/x/crypto/argon2"
)

const (
	// Length is counted in characters as the person typed them, not in bytes.
	minPassword = 8
	maxPassword = 256

	// The Argon2id cost recommended by OWASP: 19 MiB, 2 passes, 1 lane.
	argonMemory = 19 * 1024 // KiB
	argonPasses = 2
	argonLanes  = 1
	saltBytes   = 16
	keyBytes    = 32
	// A stored key shorter than this was cut, and would be too easy to hit by chance.
	minKeyBytes = 16

	// Each hash holds 19 MiB while it runs, so this caps what a burst of requests can take from the process.
	maxHashing = 4
	// One origin cannot take them all: whoever insists leaves places for the others.
	maxHashingPerOrigin = 2
)

// slots refuses instead of queuing, so that a burst holds neither memory nor connections.
// Whatever computes Argon2id takes one first, the login of APAI-7 included. They are of this process alone.
type slots struct {
	mu       sync.Mutex
	taken    int
	byOrigin map[netip.Prefix]int
}

// take gives a release that can be called more than once.
func (s *slots) take(origin netip.Prefix) (release func(), free bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.taken >= maxHashing || s.byOrigin[origin] >= maxHashingPerOrigin {
		return nil, false
	}
	if s.byOrigin == nil {
		s.byOrigin = map[netip.Prefix]int{}
	}
	s.taken++
	s.byOrigin[origin]++
	return sync.OnceFunc(func() { s.giveBack(origin) }), true
}

func (s *slots) giveBack(origin netip.Prefix) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.taken--
	if s.byOrigin[origin]--; s.byOrigin[origin] == 0 {
		delete(s.byOrigin, origin)
	}
}

// newPasswordHash answers false, without hashing, when there is no slot for this origin.
func (a *Auth) newPasswordHash(origin netip.Prefix, password string) (string, bool) {
	release, free := a.hashing.take(origin)
	if !free {
		return "", false
	}
	defer release()
	return a.hash(password), true
}

// passwordProblem says what is wrong with a new password, or "" when it can be used.
func passwordProblem(password string) string {
	switch length := utf8.RuneCountInString(password); {
	case length < minPassword:
		return fmt.Sprintf("Use pelo menos %d caracteres.", minPassword)
	case length > maxPassword:
		return fmt.Sprintf("Use no máximo %d caracteres.", maxPassword)
	default:
		return ""
	}
}

// hashPassword keeps the salt and the cost next to the hash, so the cost can grow without breaking old passwords.
// The password is hashed exactly as typed: no trimming and no case change.
func hashPassword(password string) string {
	var salt [saltBytes]byte
	_, _ = rand.Read(salt[:]) // never fails: the program stops if the system has no randomness
	key := argon2.IDKey([]byte(password), salt[:], argonPasses, argonMemory, argonLanes, keyBytes)
	return encodePassword(salt[:], key)
}

func encodePassword(salt, key []byte) string {
	return fmt.Sprintf("$argon2id$v=%d$m=%d,t=%d,p=%d$%s$%s", argon2.Version, argonMemory, argonPasses, argonLanes,
		base64.RawStdEncoding.EncodeToString(salt), base64.RawStdEncoding.EncodeToString(key))
}

// noPassword has the current cost and a key no password produces. Writing it computes nothing.
var noPassword = encodePassword(make([]byte, saltBytes), make([]byte, keyBytes))

var errStoredPassword = errors.New("auth: the stored password hash cannot be read")

// passwordMatches computes password with the salt and the cost written in stored, and compares in constant time.
func passwordMatches(stored, password string) (bool, error) {
	parts := strings.Split(stored, "$")
	if len(parts) != 6 || parts[0] != "" || parts[1] != "argon2id" || parts[2] != fmt.Sprintf("v=%d", argon2.Version) {
		return false, errStoredPassword
	}
	var memory, passes uint32
	var lanes uint8
	const cost = "m=%d,t=%d,p=%d"
	// Writing the numbers back refuses anything left over after them. Argon2 panics on zero passes or lanes.
	if _, err := fmt.Sscanf(parts[3], cost, &memory, &passes, &lanes); err != nil ||
		fmt.Sprintf(cost, memory, passes, lanes) != parts[3] || passes == 0 || lanes == 0 {
		return false, errStoredPassword
	}
	salt, saltErr := base64.RawStdEncoding.DecodeString(parts[4])
	key, keyErr := base64.RawStdEncoding.DecodeString(parts[5])
	if saltErr != nil || keyErr != nil || len(key) < minKeyBytes {
		return false, errStoredPassword
	}
	computed := argon2.IDKey([]byte(password), salt, passes, memory, lanes, uint32(len(key)))
	return subtle.ConstantTimeCompare(computed, key) == 1, nil
}
