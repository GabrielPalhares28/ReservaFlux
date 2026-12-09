# ReservaFlux

Protótipo ReservaFlux com Node.js, TypeScript e Express. O armazenamento é um
arquivo JSON local; nenhuma disponibilidade é consultada nem hospedagem é
confirmada automaticamente.

## Começar

```bash
npm install
npm run build
npm test
npm start
```

## API de solicitações

Cada conversa tem uma sessão própria. Inicie uma sessão enviando a mensagem e
somente os dados estruturados identificados nela. A resposta inclui um
`sessionId`; use-o nas próximas mensagens e envie apenas os novos dados. A API
mantém os dados anteriores, valida o conjunto progressivamente e informa o que
ainda falta. Dados inválidos retornam erros de validação sem substituir os
dados já registrados.

```http
POST /api/reservation-requests
Content-Type: application/json
```

```json
{
  "message": "Quero reservar para duas pessoas",
  "details": {
    "guestCount": 2
  }
}
```

Quando faltarem informações, a resposta inclui o identificador da conversa:

```json
{
  "kind": "needs_information",
  "sessionId": "id-da-sessao",
  "missingFields": ["guestName", "guestEmail", "checkInDate", "checkOutDate"],
  "prompt": "Para registrar a solicitação, informe: ..."
}
```

Continue a conversa enviando o mesmo `sessionId` e apenas os campos coletados
naquela mensagem:

```json
{
  "sessionId": "id-da-sessao",
  "message": "Ana Silva, de 12 a 15 de janeiro",
  "details": {
    "guestName": "Ana Silva",
    "checkInDate": "2027-01-12",
    "checkOutDate": "2027-01-15"
  }
}
```

O `sessionId` é gerado pela API na primeira chamada. O campo `message` continua
obrigatório em cada mensagem; a API recebe os dados já estruturados em `details`
e não interpreta texto livre automaticamente. Uma sessão concluída não pode
criar outra solicitação: novas mensagens para ela retornam `409`.

Os campos de `details` são: `guestName`, `guestEmail`, `checkInDate`,
`checkOutDate` (datas no formato `AAAA-MM-DD`) e `guestCount` (inteiro maior que
zero). Uma solicitação completa recebe o status `pending_confirmation`.

Consulte uma solicitação criada com:

```http
GET /api/reservation-requests/:id
```

As solicitações e sessões são armazenadas separadamente em
`src/data/reservations.json` e `src/data/sessions.json`.
