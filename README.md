# ReservaFlux

Protótipo de uma API para recebimento e registro progressivo de solicitações de hospedagem, desenvolvido com Node.js, TypeScript e Express.

O sistema coleta os dados necessários ao longo de uma sessão, valida as informações recebidas e registra solicitações completas com o status `pending_confirmation`.

**Importante:** o protótipo não consulta disponibilidade, não realiza pagamentos e não confirma hospedagens automaticamente.

## Tecnologias

- Node.js (desenvolvido e testado com a versão 24.21.0)
- TypeScript
- Express
- Vitest

## Começar

Instale as dependências:

```bash
npm install
```

Compile o projeto:

```bash
npm run build
```

Execute os testes:

```bash
npm test
```

Inicie o servidor:

```bash
npm start
```

Por padrão, a API estará disponível em:

```text
http://localhost:3000
```

## API de solicitações

### Enviar informações

**POST** `/api/reservation-requests`

Cada conversa possui uma sessão própria. Inicie uma sessão enviando uma mensagem e os dados estruturados identificados nela.

Exemplo de solicitação inicial:

```json
{
  "message": "Quero reservar para duas pessoas",
  "details": {
    "guestCount": 2
  }
}
```

Quando faltarem informações, a API retorna `200 OK` com o identificador da sessão e os campos pendentes:

```json
{
  "kind": "needs_information",
  "sessionId": "id-da-sessao",
  "missingFields": [
    "guestName",
    "guestEmail",
    "checkInDate",
    "checkOutDate"
  ],
  "prompt": "Para registrar a solicitação, informe: ..."
}
```

### Continuar uma sessão

Envie o mesmo `sessionId` nas próximas mensagens, incluindo apenas os novos dados coletados.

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

A API mantém os dados anteriores, combina as novas informações e valida o conjunto progressivamente.

O campo `message` é obrigatório em cada mensagem. Os dados são recebidos já estruturados em `details`; o sistema não interpreta texto livre automaticamente.

Uma sessão concluída não pode criar outra solicitação. Novas mensagens para uma sessão concluída retornam `409 Conflict`.

### Campos disponíveis

Os campos aceitos em `details` são:

| Campo | Descrição |
|---|---|
| `guestName` | Nome do hóspede |
| `guestEmail` | E-mail do hóspede |
| `checkInDate` | Data de entrada (`AAAA-MM-DD`) |
| `checkOutDate` | Data de saída (`AAAA-MM-DD`) |
| `guestCount` | Quantidade de hóspedes (inteiro maior que zero) |

Quando todos os dados obrigatórios estiverem preenchidos e forem válidos, a solicitação será registrada com o status `pending_confirmation`.

### Consultar uma solicitação

**GET** `/api/reservation-requests/:id`

Utilize o identificador da solicitação retornado pela API para consultar seus dados.

## Respostas HTTP

| Código | Significado |
|---|---|
| `200` | Informações pendentes ou consulta realizada |
| `201` | Solicitação criada |
| `404` | Sessão ou solicitação não encontrada |
| `409` | Sessão já concluída |
| `422` | Dados inválidos |

## Armazenamento

Os dados são armazenados localmente em arquivos JSON:

- `src/data/reservations.json`: solicitações registradas.
- `src/data/sessions.json`: sessões de coleta progressiva.

Esse armazenamento é adequado para demonstração e prototipagem, mas não oferece garantias de concorrência e durabilidade necessárias para um ambiente de produção.

## Limitações do protótipo

O ReservaFlux demonstra o fluxo de recebimento, coleta progressiva, validação e registro de solicitações de hospedagem.

Não estão implementados:

- Integração com WhatsApp ou outros canais de atendimento.
- Interpretação automática de linguagem natural ou IA.
- Integração com sistemas de gestão hoteleira (PMS).
- Consulta de disponibilidade de quartos.
- Pagamentos ou confirmação automática de reservas.
- Autenticação e painel administrativo.