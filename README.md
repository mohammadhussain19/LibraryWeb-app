# Library app (stage 4: all pages)

## Run
1. Start MongoDB as a replica set (transactions need it): `mongod --replSet rs0 --dbpath ./data`,
   then once in `mongosh`: `rs.initiate()`. Or use an Atlas connection string.
2. `npm install`, `cp .env.example .env`, edit the secret and admin password.
3. `npm run seed`, then `npm run dev`. API at http://localhost:4000/api/books

## Auth
JWT in an httpOnly, SameSite=Lax cookie, passwords hashed with bcrypt. Chosen over Auth.js,
which adds more setup for a plain email/password vanilla frontend.
`requireAuth` verifies the cookie and loads `req.user`; `requireRole('admin')` checks its role.

## Concurrency check (last copy of Dracula)
First, on the Admin page, upload an EPUB to Dracula and set its borrow fee to 0 (or set up Stripe).
Run in bash (needs `jq`):

    API=http://localhost:4000/api
    for u in a b; do curl -s -c $u.txt -H 'Content-Type: application/json' \
      -d "{\"name\":\"$u\",\"email\":\"$u@test.com\",\"password\":\"password123\"}" $API/auth/register; echo; done
    ID=$(curl -s "$API/books?search=Dracula" | jq -r '.books[0]._id')
    for u in a b; do curl -s -o /dev/null -w "$u %{http_code}\n" -b $u.txt -X POST $API/borrows/$ID & done; wait

Expect one `201` and one `409`.

## Stripe webhooks
1. Put your test secret key in `.env`, then `stripe login`.
2. `stripe listen --forward-to localhost:4000/api/webhooks/stripe`, copy the `whsec_...` into `STRIPE_WEBHOOK_SECRET`, restart the app.
3. Using a cookie jar and book ID from the check below:
   `curl -b a.txt -H 'Content-Type: application/json' -d "{\"bookIds\":[\"$ID\"]}" localhost:4000/api/checkout`
4. Open the returned URL, pay with card 4242 4242 4242 4242. The listener should show `200`.
   Replay with `stripe events resend <event_id>`: nothing changes.

Note: two different carts that share a book can both be paid; refund one in Stripe.

## Uploads
Log in as the admin and use the Admin page, or:
`curl -b admin.txt -F cover=@cover.jpg -F epub=@book.epub localhost:4000/api/books/$ID/files`
Only EPUB is supported. PDF would need its own upload rule, content type and viewer.

## Paid borrow
A borrow fee above 0 reserves a copy and opens Stripe Checkout; the loan starts when the webhook arrives, so keep `stripe listen` running. Unpaid reservations are released after about 40 minutes. A fee of 0 borrows at once.

## Google sign-in
1. In Google Cloud Console, create an OAuth client ID of type "Web application".
2. Add the authorized redirect URI `http://localhost:4000/api/auth/google/callback`.
3. Put the client ID and secret in `.env`, set `CLIENT_URL=http://localhost:4000`, restart.

Signing in with Google to an existing email/password account removes the old password
(set a new one under Account). Admin accounts keep password login only.
