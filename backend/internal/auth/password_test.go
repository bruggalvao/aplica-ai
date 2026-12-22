package auth

import (
	"encoding/base64"
	"fmt"
	"testing"

	"golang.org/x/crypto/argon2"
)

func TestOnlyThePasswordAsTypedMatches(t *testing.T) {
	const password = "  Senha Çom acento  "
	stored := hashPassword(password)

	for _, test := range []struct {
		typed string
		want  bool
	}{
		{password, true},
		{"Senha Çom acento", false},
		{"  senha çom acento  ", false},
		{"  Senha Com acento  ", false},
		{"outra senha qualquer", false},
		{"", false},
	} {
		matches, err := passwordMatches(stored, test.typed)
		if err != nil {
			t.Fatalf("%q: %v", test.typed, err)
		}
		if matches != test.want {
			t.Errorf("%q matches: %v, want %v", test.typed, matches, test.want)
		}
	}
}

// The cost may grow: passwords saved before that must keep working.
func TestPasswordSavedWithAnotherCostStillMatches(t *testing.T) {
	salt := []byte("0123456789abcdef")
	key := argon2.IDKey([]byte("senha antiga"), salt, 3, 8*1024, 2, 24)
	stored := fmt.Sprintf("$argon2id$v=19$m=8192,t=3,p=2$%s$%s",
		base64.RawStdEncoding.EncodeToString(salt), base64.RawStdEncoding.EncodeToString(key))

	if matches, err := passwordMatches(stored, "senha antiga"); err != nil || !matches {
		t.Fatalf("matches: %v, err: %v, want a match", matches, err)
	}
	if matches, err := passwordMatches(stored, "senha nova"); err != nil || matches {
		t.Fatalf("matches: %v, err: %v, want no match and no error", matches, err)
	}
}

// A damaged record is a failure of ours. It never lets anyone in, and it is not "wrong password" either.
func TestDamagedPasswordRecordIsAnError(t *testing.T) {
	const salt, key = "MDEyMzQ1Njc4OWFiY2RlZg", "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY"
	for name, stored := range map[string]string{
		"empty":            "",
		"plain password":   "senha em texto puro",
		"another scheme":   "$argon2i$v=19$m=19456,t=2,p=1$" + salt + "$" + key,
		"another version":  "$argon2id$v=16$m=19456,t=2,p=1$" + salt + "$" + key,
		"missing cost":     "$argon2id$v=19$m=19456,t=2$" + salt + "$" + key,
		"text after cost":  "$argon2id$v=19$m=19456,t=2,p=1x$" + salt + "$" + key,
		"no passes":        "$argon2id$v=19$m=19456,t=0,p=1$" + salt + "$" + key,
		"no lanes":         "$argon2id$v=19$m=19456,t=2,p=0$" + salt + "$" + key,
		"salt not base64":  "$argon2id$v=19$m=19456,t=2,p=1$***$" + key,
		"key not base64":   "$argon2id$v=19$m=19456,t=2,p=1$" + salt + "$***",
		"empty key":        "$argon2id$v=19$m=19456,t=2,p=1$" + salt + "$",
		"cut key":          "$argon2id$v=19$m=19456,t=2,p=1$" + salt + "$MDE",
		"extra part":       "$argon2id$v=19$m=19456,t=2,p=1$" + salt + "$" + key + "$x",
		"text before hash": "x$argon2id$v=19$m=19456,t=2,p=1$" + salt + "$" + key,
	} {
		matches, err := passwordMatches(stored, "senha qualquer")
		if err == nil || matches {
			t.Errorf("%s: matches %v, err %v, want only an error", name, matches, err)
		}
	}
}

// The login checks an email without account against this, so that it costs what a real one costs.
func TestStandInHashHasTheCurrentCostAndMatchesNothing(t *testing.T) {
	saved := hashPassword("qualquer senha")
	if len(noPassword) != len(saved) || noPassword[:len("$argon2id$v=19$m=19456,t=2,p=1$")] != saved[:len("$argon2id$v=19$m=19456,t=2,p=1$")] {
		t.Fatalf("stand-in %q does not have the shape of %q", noPassword, saved)
	}
	if matches, err := passwordMatches(noPassword, ""); err != nil || matches {
		t.Fatalf("matches: %v, err: %v, want no match and no error", matches, err)
	}
}

// The shortest key that is still read: one byte more of demand would refuse a record that is whole.
func TestShortestAcceptedKeyStillMatches(t *testing.T) {
	salt := []byte("0123456789abcdef")
	key := argon2.IDKey([]byte("senha antiga"), salt, 2, 19*1024, 1, 16)
	stored := fmt.Sprintf("$argon2id$v=19$m=19456,t=2,p=1$%s$%s",
		base64.RawStdEncoding.EncodeToString(salt), base64.RawStdEncoding.EncodeToString(key))

	if matches, err := passwordMatches(stored, "senha antiga"); err != nil || !matches {
		t.Fatalf("matches: %v, err: %v, want a match", matches, err)
	}
}
