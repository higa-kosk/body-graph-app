# 1. ビルドステージ
FROM --platform=$BUILDPLATFORM golang:1.27-alpine AS builder

WORKDIR /app

# 依存関係のキャッシュを活用
COPY go.mod go.sum ./
RUN go mod download

# ソースコードをコピーしてバイナリ生成
COPY . .

ARG TARGETOS=linux
ARG TARGETARCH=amd64
RUN CGO_ENABLED=0 GOOS=${TARGETOS} GOARCH=${TARGETARCH} go build -trimpath -ldflags="-s -w" -o /out/server ./cmd/server

# 2. 実行ステージ
FROM alpine:3.20

RUN apk --no-cache add ca-certificates tzdata && \
	adduser -D -u 10001 appuser

WORKDIR /app
COPY --chown=appuser:appuser --from=builder /out/server /app/server

ENV TZ=Asia/Tokyo
EXPOSE 8080
USER appuser

CMD [ "/app/server" ]