# Arithmetic Calculator

A small Node.js web app with an arithmetic calculator and a comments and notes panel. The calculator runs in the browser. The server saves comments to a database, and its status is available at `GET /api/health`.

## Run on your laptop

Open a terminal in this project folder and run the following. Use Node.js 22.13 or newer.

```sh
node --version
npm ci
npm start
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000) in your browser. Keep the terminal running while you use the app. Press **Ctrl+C** in that terminal to stop it.

While editing `server.js`, use `npm run dev` in place of `npm start` to restart the server automatically after saving. Refresh the browser to see changes to files in `public/`.

## Saved comments

Enter a note and click **comment** to save it. Click **Show history** to see all saved comments, grouped by date in your browser's time zone. The newest comment appears at the bottom.

Locally, the server creates `data/comments.sqlite` automatically and reuses it across restarts. To use PostgreSQL, set `DATABASE_URL` to the database connection string. See [the Render deployment guide](docs/render-deploy.txt) for hosted setup.

The history is shared. Anyone who can open the app can read and add comments.

## Open from another device on your Wi-Fi

On the Ubuntu computer hosting the app, stop the server if it is already running. Then run `HOST=0.0.0.0 npm start` to allow connections from your local network. Run `hostname -I` in a second Ubuntu terminal to find the computer's local IP address. On your laptop or phone, join the same Wi-Fi and open that address with port 3000, for example `http://192.168.1.42:3000`.

## Where to edit

| File | Purpose |
| --- | --- |
| `public/index.html` | Page layout and text |
| `public/styles.css` | Page styles |
| `public/app.js` | Calculator and comments logic that runs in the browser |
| `server.js` | HTTP server and API routes |
| `comments-store.js` | SQLite and PostgreSQL storage for comments |
