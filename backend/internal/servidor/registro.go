package servidor

import (
	"log/slog"
	"net/http"
	"time"
)

type respostaObservada struct {
	http.ResponseWriter
	status int
}

func (r *respostaObservada) WriteHeader(status int) {
	if r.status == 0 {
		r.status = status
	}
	r.ResponseWriter.WriteHeader(status)
}

func (r *respostaObservada) Write(corpo []byte) (int, error) {
	if r.status == 0 {
		r.status = http.StatusOK
	}
	return r.ResponseWriter.Write(corpo)
}

func (r *respostaObservada) Unwrap() http.ResponseWriter { return r.ResponseWriter }

func registrarPedidos(registro *slog.Logger, proximo http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, pedido *http.Request) {
		inicio := time.Now()
		resposta := &respostaObservada{ResponseWriter: w}
		proximo.ServeHTTP(resposta, pedido)
		if resposta.status == 0 {
			resposta.status = http.StatusOK
		}
		registro.InfoContext(pedido.Context(), "pedido",
			"metodo", pedido.Method,
			"rota", pedido.Pattern,
			"status", resposta.status,
			"duracao_ms", time.Since(inicio).Milliseconds(),
		)
	})
}
