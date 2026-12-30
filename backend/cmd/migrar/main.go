// Command migrar shows the pending migrations of a database and applies them only when asked to.
package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"os/signal"
	"strings"

	"github.com/jackc/pgx/v5/pgconn"

	"github.com/lucasmarujo/FastApply/backend/internal/database"
)

const varDirectURL = "BANCO_URL_DIRETA"

// The errors of pgx carry the user, and the address carries the password: neither is ever printed.
var (
	errAddress = fmt.Errorf("a variável %s está vazia ou não é um endereço do PostgreSQL", varDirectURL)
	errPooler  = fmt.Errorf("a variável %s aponta para a conexão compartilhada (-pooler): use a conexão direta", varDirectURL)
	errConnect = fmt.Errorf("não foi possível conectar: confira a variável %s e se o banco está no ar", varDirectURL)
	errUsage   = errors.New("uso: migrar mostra o que falta; migrar --aplicar aplica")
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	err := run(ctx, os.Stdout, os.Args[1:], os.Getenv)
	stop()
	if err != nil {
		fmt.Fprintln(os.Stderr, "Erro:", err)
		os.Exit(1)
	}
}

func run(ctx context.Context, out io.Writer, args []string, getenv func(string) string) error {
	apply := len(args) == 1 && args[0] == "--aplicar"
	if len(args) > 0 && !apply {
		return errUsage
	}
	address := getenv(varDirectURL)
	target, err := pgconn.ParseConfig(address)
	// A blank address would silently use the local defaults.
	if err != nil || strings.TrimSpace(address) == "" {
		return errAddress
	}
	hosts := []string{target.Host}
	for _, fallback := range target.Fallbacks {
		hosts = append(hosts, fallback.Host)
	}
	if strings.Contains(strings.ToLower(strings.Join(hosts, " ")), "-pooler") {
		return errPooler
	}
	if _, err := fmt.Fprintf(out, "Banco: %s\nServidor: %s\n", target.Database, target.Host); err != nil {
		return err
	}

	pool, err := database.Connect(ctx, address)
	if err != nil {
		return errConnect
	}
	defer pool.Close()
	pending, err := database.Pending(ctx, pool)
	if errors.Is(err, database.ErrUnreachable) {
		return errConnect
	}
	if err != nil {
		return fmt.Errorf("conferir as migrações: %w", err)
	}
	if len(pending) == 0 {
		_, err = fmt.Fprintln(out, "Nada para aplicar.")
		return err
	}
	if _, err := fmt.Fprintf(out, "Falta aplicar:\n  %s\n", strings.Join(pending, "\n  ")); err != nil {
		return err
	}
	if !apply {
		_, err = fmt.Fprintln(out, "Nada mudou. Para aplicar, rode de novo com --aplicar.")
		return err
	}
	if err := database.Migrate(ctx, pool); errors.Is(err, database.ErrUnreachable) {
		return errConnect
	} else if err != nil {
		return fmt.Errorf("aplicar as migrações: %w", err)
	}
	_, err = fmt.Fprintln(out, "Tudo aplicado.")
	return err
}
