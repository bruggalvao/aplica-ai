// Package request reads JSON requests and gives the answers that every resource shares.
package request

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/lucasmarujo/FastApply/backend/internal/problem"
)

const (
	// MaxBody fits the longest notes with every character escaped.
	MaxBody = 128 << 10
	// KeyHeader names one sending, so that a retry does not create a second record.
	KeyHeader = "Idempotency-Key"
)

var (
	uuidPattern = regexp.MustCompile(`^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$`)
	keyPattern  = regexp.MustCompile(`^[!-~]{1,200}$`)
)

// IsUUID tells an id the database can look up from one that can only be unknown.
func IsUUID(id string) bool { return uuidPattern.MatchString(id) }

// Key returns the request's Idempotency-Key, or answers the request itself when it is missing or invalid.
func Key(w http.ResponseWriter, r *http.Request) (string, bool) {
	key := r.Header.Get(KeyHeader)
	if !keyPattern.MatchString(key) {
		Refuse(w, problem.Field{Name: KeyHeader, Message: "Envie um código único por envio, de 1 a 200 caracteres, sem espaço nem acento."})
		return "", false
	}
	return key, true
}

// Fields keeps each value raw, so that one wrong type does not hide the other wrong fields.
type Fields map[string]json.RawMessage

// Read reports whether the field came with a value of the right type.
func Read[T any](body Fields, name string) (value T, ok bool) {
	raw, sent := body[name]
	if !sent || bytes.Equal(raw, []byte("null")) {
		return value, false
	}
	return value, json.Unmarshal(raw, &value) == nil
}

// Body answers the request itself when the body cannot be read.
func Body(w http.ResponseWriter, r *http.Request) (body Fields, ok bool) {
	raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, MaxBody))
	if _, tooLarge := errors.AsType[*http.MaxBytesError](err); tooLarge {
		problem.Write(w, http.StatusRequestEntityTooLarge, problem.TooLarge, "O pedido passa de 128 KiB.")
		return nil, false
	}
	if err != nil || json.Unmarshal(raw, &body) != nil {
		Refuse(w)
		return nil, false
	}
	return body, true
}

// Refuse answers a request that cannot be understood, naming the wrong parts when there are any.
func Refuse(w http.ResponseWriter, wrong ...problem.Field) {
	problem.Write(w, http.StatusBadRequest, problem.InvalidRequest, "Não deu para entender o pedido.", wrong...)
}

// RefuseFields answers a request whose fields break a rule. Nothing is saved.
func RefuseFields(w http.ResponseWriter, wrong []problem.Field) {
	problem.Write(w, http.StatusUnprocessableEntity, problem.InvalidFields, "Confira os campos e tente de novo.", wrong...)
}

func OneOf(field string, values []string) problem.Field {
	return problem.Field{Name: field, Message: "Use um destes valores: " + strings.Join(values, ", ") + "."}
}

// Refusal is an answer for the person, and not a failure of the API.
type Refusal struct {
	Status int
	Code   problem.Code
	Detail string
}

func (r Refusal) Error() string { return r.Detail }

// Fail answers a refusal as it is, and anything else as an internal error, logged without what the person sent.
func Fail(w http.ResponseWriter, r *http.Request, log *slog.Logger, err error) {
	if refused, ok := errors.AsType[Refusal](err); ok {
		problem.Write(w, refused.Status, refused.Code, refused.Detail)
		return
	}
	log.ErrorContext(r.Context(), "o pedido falhou", "erro", err.Error())
	problem.Write(w, http.StatusInternalServerError, problem.Internal, "Algo deu errado. Tente de novo em instantes.")
}

func WriteJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}

// Now has the precision of the dates in the contract, so what the client sends back matches what is stored.
func Now() time.Time {
	return time.Now().Truncate(time.Millisecond)
}

// NextUpdate is now, or a millisecond after the last update, so that every change moves the version a client holds.
func NextUpdate(last time.Time) time.Time {
	at := Now()
	if next := last.Add(time.Millisecond); at.Before(next) {
		return next
	}
	return at
}
