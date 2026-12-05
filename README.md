# Node.js Starter

A small web app using Node.js, HTML, CSS, and browser JavaScript. Open the home page to check the server status. The browser gets that status from `GET /api/health`.

## Run on your laptop

Open a terminal in this project folder and run the following. Use Node.js 22 or newer. The project has zero npm dependencies.

```sh
node --version
npm start
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000) in your browser. Keep the terminal running while you use the app. Press **Ctrl+C** in that terminal to stop it.

While editing `server.js`, use `npm run dev` in place of `npm start` to restart the server automatically after saving. Refresh the browser to see changes to files in `public/`.

## Open from another device on your Wi-Fi

On the Ubuntu computer hosting the app, stop the server if it is already running. Then run `HOST=0.0.0.0 npm start` to allow connections from your local network. Run `hostname -I` in a second Ubuntu terminal to find the computer's local IP address. On your laptop or phone, join the same Wi-Fi and open that address with port 3000, for example `http://192.168.1.42:3000`.

## Where to edit

| File | Purpose |
| --- | --- |
| `public/index.html` | Page layout and text |
| `public/styles.css` | Page styles |
| `public/app.js` | Browser code that fetches and shows server status |
| `server.js` | HTTP server and API routes |
