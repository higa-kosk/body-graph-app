package mailer

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/smtp"
	"os"
	"strings"
	"time"
)

// Sender: メール送信手段を抽象化するインターフェース
// 今後SES/SendGrid/別SMTPに切り替える時はこの実装を差替える
type Sender interface {
	SendOTP(ctx context.Context, toEmail, code string) error
}

// NewFromEnvは環境変数MAIL_SENDERに応じて適切な送信ドライバを返す
// 未指定時は安全の為、標準出力ログ（開発用）にフォールバック
func NewFromEnv() (Sender, error) {
	driver := strings.ToLower(strings.TrimSpace(os.Getenv("MAIL_DRIVER")))
	from := strings.TrimSpace(os.Getenv("MAIL_FROM"))
	isProd := strings.EqualFold(strings.TrimSpace(os.Getenv("APP_ENV")), "production")

	switch driver {
	case "resend":
		apiKey := strings.TrimSpace(os.Getenv("RESEND_API_KEY"))
		if apiKey == "" || from == "" {
			return nil, errors.New("RESEND_API_KEY and MAIL_FROM are required when MAIL_DRIVER=resend")
		}
		return &ResendSender{
			APIKey: apiKey,
			From:   from,
			Client: &http.Client{Timeout: 10 * time.Second},
		}, nil

	case "smtp":
		host := strings.TrimSpace(os.Getenv("SMTP_HOST"))
		port := strings.TrimSpace(os.Getenv("SMTP_PORT"))
		user := strings.TrimSpace(os.Getenv("SMTP_USER"))
		pass := strings.TrimSpace(os.Getenv("SMTP_PASS"))
		if port == "" {
			port = "587"
		}
		if host == "" || from == "" {
			return nil, errors.New("SMTP_HOST and MAIL_FROM are required when MAIL_DRIVER=smtp")
		}
		return &SMTPSender{
			Host: host,
			Port: port,
			User: user,
			Pass: pass,
			From: from,
		}, nil

	case "", "log":
		if isProd {
			return nil, errors.New("MAIL_DRIVER=log is not allowed in production")
		}
		return &LogSender{}, nil

	default:
		return nil, fmt.Errorf("unsupported MAIL_SENDER: %s", driver)
	}
}

func buildOTPMessage(code string) (subject, textBody string) {
	subject = "【Body Graph】認証コードのお知らせ"
	textBody = fmt.Sprintf(
		"Body Graphをご利用いただき、ありがとうございます。\n\n"+
			"認証コード： %s\n\n"+
			"※このコードの有効期限は10分間です。\n"+
			"※このメールは送信専用のメールアドレスから送信している為、\nご返信いただいても回答できない事をご了承下さいませ\n"+
			"※心当たりがない場合は、このメールを破棄してください。\n",
		code,
	)
	return subject, textBody
}

// --- 1. Resend API 実装 ---

type ResendSender struct {
	APIKey string
	From   string
	Client *http.Client
}

func (s *ResendSender) SendOTP(ctx context.Context, toEmail, code string) error {
	subject, textBody := buildOTPMessage(code)

	payload := map[string]any{
		"from":    s.From, // 例："Body Graph <noreply@higa-kosk.works>"
		"to":      []string{toEmail},
		"subject": subject,
		"text":    textBody,
	}
	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return fmt.Errorf("marshal resend payload: %w", err)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.resend.com/emails", bytes.NewReader(bodyBytes))
	if err != nil {
		return fmt.Errorf("create resend request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+s.APIKey)
	req.Header.Set("Content-Type", "application/json")

	resp, err := s.Client.Do(req)
	if err != nil {
		return fmt.Errorf("send resend request: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 300 {
		respBody, _ := io.ReadAll(io.LimitReader(resp.Body, 1024))
		return fmt.Errorf("resend api error (status=%d): %s", resp.StatusCode, string(respBody))
	}
	return nil
}

// --- 2. 汎用SMTP実装（将来の切り替え用） ---

type SMTPSender struct {
	Host string
	Port string
	User string
	Pass string
	From string
}

func (s *SMTPSender) SendOTP(_ context.Context, toEmail, code string) error {
	subject, textBody := buildOTPMessage(code)

	msg := strings.Join([]string{
		fmt.Sprintf("From: %s", s.From),
		fmt.Sprintf("To: %s", toEmail),
		fmt.Sprintf("Subject: %s", subject),
		"MIME-Version: 1.0",
		"Content-Type: text/plain; charset=UTF-8",
		"",
		textBody,
	}, "\r\n")

	addr := fmt.Sprintf("%s:%s", s.Host, s.Port)
	var auth smtp.Auth
	if s.User != "" && s.Pass != "" {
		auth = smtp.PlainAuth("", s.User, s.Pass, s.Host)
	}

	if err := smtp.SendMail(addr, auth, s.From, []string{toEmail}, []byte(msg)); err != nil {
		return fmt.Errorf("smtp send mail: %w", err)
	}
	return nil
}

// --- 3. 開発用ログ出力実装 ---

type LogSender struct{}

func (s *LogSender) SendOTP(_ context.Context, toEmail, code string) error {
	log.Printf("[DEV OTP MAIL] to=%s code=%s", toEmail, code)
	return nil
}
