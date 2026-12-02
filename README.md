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

Envie uma mensagem simulada e os dados já coletados. Quando faltarem dados, a API
responde com os campos necessários; o cliente deve reenviar a mensagem e os
detalhes acumulados. Dados inválidos retornam erros de validação.

```http
POST /api/reservation-requests
Content-Type: application/json
```

```json
{
  "message": "Quero reservar para duas pessoas",
  "details": {
    "guestName": "Ana Silva",
    "guestEmail": "ana@example.com",
    "checkInDate": "2027-01-12",
    "checkOutDate": "2027-01-15",
    "guestCount": 2
  }
}
```

Os campos de `details` são: `guestName`, `guestEmail`, `checkInDate`,
`checkOutDate` (datas no formato `AAAA-MM-DD`) e `guestCount` (inteiro maior que
zero). Uma solicitação completa recebe o status `pending_confirmation`.

Consulte uma solicitação criada com:

```http
GET /api/reservation-requests/:id
```

O arquivo local de dados é `src/data/reservations.json`.
