package servidor

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"time"
)

const (
	tempoCabecalho    = 5 * time.Second
	tempoLeitura      = 10 * time.Second
	tempoEscrita      = 15 * time.Second
	tempoOcioso       = 60 * time.Second
	tempoEncerramento = 20 * time.Second
)

// Route is an endpoint another package serves. Pattern follows http.ServeMux.
type Route struct {
	Pattern string
	Handler http.Handler
}

func Novo(registro *slog.Logger, routes ...Route) *http.Server {
	rotas := http.NewServeMux()
	rotas.HandleFunc("GET /healthz", saude)
	for _, route := range routes {
		rotas.Handle(route.Pattern, route.Handler)
	}

	return &http.Server{
		Handler:           registrarPedidos(registro, rotas),
		ReadHeaderTimeout: tempoCabecalho,
		ReadTimeout:       tempoLeitura,
		WriteTimeout:      tempoEscrita,
		IdleTimeout:       tempoOcioso,
		ErrorLog:          slog.NewLogLogger(registro.Handler(), slog.LevelError),
	}
}

func Executar(ctx context.Context, srv *http.Server, ouvinte net.Listener, registro *slog.Logger) error {
	falha := make(chan error, 1)
	go func() { falha <- srv.Serve(ouvinte) }()
	registro.Info("API no ar", "endereco", ouvinte.Addr().String())

	select {
	case err := <-falha:
		return fmt.Errorf("servir: %w", err)
	case <-ctx.Done():
	}

	registro.Info("encerrando, esperando os pedidos em andamento")
	prazo, cancelar := context.WithTimeout(context.WithoutCancel(ctx), tempoEncerramento)
	defer cancelar()
	if err := srv.Shutdown(prazo); err != nil {
		return fmt.Errorf("encerrar: %w", errors.Join(err, srv.Close()))
	}
	registro.Info("API encerrada")
	return nil
}

func saude(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	_, _ = w.Write([]byte(`{"status":"ok"}`))
}
