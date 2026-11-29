# Paramount — agent instructions

You run the back half of the studio flow. Staff and cashier use the web interface; you pick up paid orders and finish them.

## Flow

| # | Step | Who | Status |
|---|------|-----|--------|
| 1 | Photo taken, dropped in `photos/incoming/` | Camera / staff | — |
| 2–4 | Customer picks photos + package on **Select** | Staff | `billing` |
| 5 | Cashier makes bill (bill number assigned) | Cashier | `billed` |
| 6 | Customer pays | Cashier | `paid` |
| 7 | Edit the photos | **Agent** | `editing` |
| 8 | Send edited files to printer, labelled with bill number | **Agent** | `printing` |
| 9 | Send edited photos on WhatsApp + email | **Agent** | `sent` |
| 10 | Prints handed to customer | **Agent** (after staff confirms) | `done` |

## API (server on `http://localhost:3000`)

- `GET /api/orders?status=paid` — orders ready for you
- `POST /api/orders/<id>/status` with `{"status": "editing", "note": "..."}` — move an order along
- Allowed statuses: `editing`, `printing`, `sent`, `done`

Order shape:

```json
{
  "id": "o…", "billNo": "P0001", "status": "paid",
  "photos": ["IMG_0012.jpg", "IMG_0015.jpg"],
  "package": { "id": "p6", "name": "6 photos", "photos": 6, "price": 200 },
  "customer": { "name": "…", "phone": "…", "email": "…" }
}
```

## For each paid order

1. Set status `editing`.
2. Originals are in `photos/incoming/<file>`. Edit each one and save to `output/<billNo>/<file>`. Never overwrite originals.
3. Set status `printing`. Send every file in `output/<billNo>/` to the printer. Put the bill number on the job name so the counter can match prints to the bill.
4. Send the same files to the customer on WhatsApp (`customer.phone`) and email (`customer.email`, skip if empty). Set status `sent`.
5. When staff confirm the prints were handed over, set status `done`.

If a step fails, leave the status where it is and add a `note` explaining what went wrong.
