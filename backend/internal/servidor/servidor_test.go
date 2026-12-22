package servidor

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

const espera = 5 * time.Second

func TestRotas(t *testing.T) {
	casos := []struct {
		nome, metodo, caminho string
		status                int
	}{
		{"saúde", http.MethodGet, "/healthz", http.StatusOK},
		{"método errado", http.MethodPost, "/healthz", http.StatusMethodNotAllowed},
		{"rota que não existe", http.MethodGet, "/nada", http.StatusNotFound},
	}
	for _, caso := range casos {
		t.Run(caso.nome, func(t *testing.T) {
			resposta := httptest.NewRecorder()
			Novo(slog.New(slog.DiscardHandler)).Handler.ServeHTTP(resposta, httptest.NewRequest(caso.metodo, caso.caminho, nil))
			if resposta.Code != caso.status {
				t.Fatalf("status = %d, esperado %d", resposta.Code, caso.status)
			}
		})
	}
}

func TestRegistroDoPedidoNaoGuardaOEndereco(t *testing.T) {
	var saida bytes.Buffer
	srv := Novo(slog.New(slog.NewJSONHandler(&saida, nil)))
	srv.Handler.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/healthz?token=valor-secreto", nil))

	var linha struct {
		Metodo string `json:"metodo"`
		Rota   string `json:"rota"`
		Status int    `json:"status"`
	}
	if err := json.Unmarshal(saida.Bytes(), &linha); err != nil {
		t.Fatalf("o log não é JSON: %v", err)
	}
	if linha.Metodo != http.MethodGet || linha.Rota != "GET /healthz" || linha.Status != http.StatusOK {
		t.Errorf("log inesperado: %+v", linha)
	}
	if strings.Contains(saida.String(), "valor-secreto") {
		t.Errorf("o log mostra o endereço completo: %s", saida.String())
	}
}

func TestTemposLimite(t *testing.T) {
	srv := Novo(slog.New(slog.DiscardHandler))
	if srv.ReadHeaderTimeout <= 0 || srv.ReadTimeout <= 0 || srv.WriteTimeout <= 0 || srv.IdleTimeout <= 0 {
		t.Fatal("o servidor precisa de tempo limite de leitura, escrita e ociosidade")
	}
	if tempoEncerramento <= srv.WriteTimeout {
		t.Fatal("o encerramento precisa esperar mais do que a resposta mais longa")
	}
}

func TestEncerraDepoisDoPedidoEmAndamento(t *testing.T) {
	registro := slog.New(slog.DiscardHandler)
	srv := Novo(registro)
	chegou, liberar := make(chan struct{}), make(chan struct{})
	srv.Handler = http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		close(chegou)
		<-liberar
		_, _ = io.WriteString(w, "completo")
	})
	ouvinte, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	ctx, parar := context.WithCancel(t.Context())
	defer parar()
	fim := make(chan error, 1)
	go func() { fim <- Executar(ctx, srv, ouvinte, registro) }()

	type resultado struct {
		corpo string
		err   error
	}
	pedido := make(chan resultado, 1)
	go func() {
		resposta, err := http.Get("http://" + ouvinte.Addr().String())
		if err != nil {
			pedido <- resultado{err: err}
			return
		}
		corpo, err := io.ReadAll(resposta.Body)
		pedido <- resultado{string(corpo), errors.Join(err, resposta.Body.Close())}
	}()

	<-chegou
	parar()
	select {
	case err := <-fim:
		t.Fatalf("encerrou antes de terminar o pedido: %v", err)
	case <-time.After(100 * time.Millisecond):
	}
	close(liberar)

	if r := <-pedido; r.err != nil || r.corpo != "completo" {
		t.Fatalf("o pedido não terminou: %+v", r)
	}
	select {
	case err := <-fim:
		if err != nil {
			t.Fatal(err)
		}
	case <-time.After(espera):
		t.Fatal("a API não encerrou")
	}
}
