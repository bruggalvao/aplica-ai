// Package problem writes API errors as RFC 9457 problem details.
package problem

import (
	"encoding/json"
	"net/http"
)

type Code string

const (
	NoSession       Code = "sem_sessao"
	NotFound        Code = "nao_encontrado"
	OriginRefused   Code = "origem_recusada"
	TooManyAttempts Code = "muitas_tentativas"
	Internal        Code = "erro_interno"
	InvalidRequest  Code = "dados_invalidos"
	InvalidFields   Code = "validacao_falhou"
	Conflict        Code = "conflito"
	TooLarge        Code = "pedido_grande"
	InvalidInvite   Code = "convite_invalido"
	LinkInvalid     Code = "link_invalido"
	OwnerOnly       Code = "so_dono"
	// WrongCredentials never says which of the email and the password was wrong.
	WrongCredentials Code = "credenciais_invalidas"
	// AccessBlocked is only said to who has the right password.
	AccessBlocked Code = "acesso_bloqueado"
)

// Field says what is wrong with one field of the request.
type Field struct {
	Name    string `json:"campo"`
	Message string `json:"mensagem"`
}

type body struct {
	Type   string  `json:"type"`
	Title  string  `json:"title"`
	Status int     `json:"status"`
	Detail string  `json:"detail"`
	Code   Code    `json:"codigo"`
	Fields []Field `json:"campos,omitempty"`
}

func Write(w http.ResponseWriter, status int, code Code, detail string, wrong ...Field) {
	w.Header().Set("Content-Type", "application/problem+json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body{"about:blank", http.StatusText(status), status, detail, code, wrong})
}
