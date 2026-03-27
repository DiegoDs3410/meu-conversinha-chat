# 💬 Conversinha v2 — Matchmaking

Chat aleatório com matchmaking em tempo real. Node.js + Socket.io.

## Stack
- **Backend**: Node.js, Express, Socket.io
- **Frontend**: HTML5 + Tailwind CSS (CDN), Vanilla JS

## Funcionalidades
- ✅ Perfil: apelido, gênero, preferência, sala (Casual / +18)
- ✅ Fila de matchmaking com compatibilidade bidirecional de gênero
- ✅ Sala privada automática via Socket.io rooms
- ✅ Botão "Próximo" para pular e reentrar na fila
- ✅ Tela "Parceiro foi embora" com opções de requeue ou voltar ao perfil
- ✅ Indicador de digitação em tempo real
- ✅ Contador de pessoas online (broadcast global)
- ✅ Timer de espera na fila
- ✅ Design dark mode com 4 telas animadas

## Lógica de Matchmaking

```
User entra na fila
  └─ Server percorre a fila da mesma sala
       └─ Testa compatibilidade bidirecional:
            A.preference == B.gender  &&  B.preference == A.gender
       └─ Se encontrou → cria sala privada (roomId aleatório)
                       → emite match_found para os dois
       └─ Se não → adiciona A na fila e aguarda
```

## Estrutura de Arquivos

```
conversinha/
├── server.js           ← Engine de matchmaking + Socket.io
├── package.json
├── README.md
└── public/
    └── index.html      ← 4 telas: Profile → Waiting → Chat → Left
```

## Rodando localmente

```bash
npm install
npm start
# Abra http://localhost:3000 em duas abas para testar o match
```

## Deploy no Render (gratuito)

1. Suba o projeto no GitHub
2. [render.com](https://render.com) → New Web Service → conectar repo
3. Build Command: `npm install`
4. Start Command: `npm start`
5. Deploy ✅

## Deploy no Railway

```bash
# Instale a CLI e faça login
railway login
railway init
railway up
```
