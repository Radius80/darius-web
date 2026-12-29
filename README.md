# Arithmetic Calculator

A small Node.js web app with an arithmetic calculator and a comments and notes panel. The calculator runs in the browser. The server handles comments and reports its status at `GET /api/health`.

## Run on your laptop

Open a terminal in this project folder and run the following. Use Node.js 22.13 or newer.

```sh
node --version
npm ci
npm start
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000) in your browser. After sign-in, the navigation links to Calculator, Message board, and Ground rules. Keep the terminal running while you use the app. Press **Ctrl+C** in that terminal to stop it.

While editing `server.js`, use `npm run dev` in place of `npm start` to restart the server automatically after saving. Refresh the browser to see changes to files in `public/`.

## Student sign-in

Sign in with a name and student number from `static_data/AdminLoginDetails.txt`. The first line is `Name|||StudentNumber|||Role`. Each account in the bundled roster has the `admin` role. Restart the server after editing the roster.

Set `ADMIN_LOGIN_DETAILS_PATH` to load a roster from a different location. The server still accepts `LOGIN_DETAILS_PATH` if the new variable is unset.

The server verifies the pair and uses the roster spelling of the name on comments. A session lasts up to eight hours or until the student signs out or the server restarts. For a demo, see the [Render deployment guide](docs/render-deploy.txt) for how to deploy a roster with test entries.

## Saved comments

On the **Message board** page, enter a note and click **Post comment** to save it. The board loads your shared history when you open it and shows new posts as they arrive. Comments are grouped by date in your browser's time zone, with the newest at the bottom. Use **Refresh history** to reload manually.

Edit `diskAllocated` in [config.json](config.json), then restart the app or redeploy it.

- `false` (default) keeps the latest 500 comments in server memory. Reloading the page preserves them while the server is running. Restarting, redeploying, or spinning down clears them.
- `true` enables persistent storage. Locally, the server creates and reuses `data/comments.sqlite` by default. Set `COMMENTS_DB_PATH` to use a different SQLite file or `DATABASE_URL` to use PostgreSQL. See [the Render deployment guide](docs/render-deploy.txt) for hosted setup.

Signed-in students share the comment history. Comments saved before sign-in was added display **Unknown author**.

## Ground rules

The **Ground rules** page lists the three rules in `static_data/GroundRules.txt` first. Any signed-in student can suggest a new rule. Each admin can vote yes or no on a suggestion and can change that vote until the rule is approved. The yes percentage uses the total number of admins, including those who have yet to vote. More than 50% yes adds the suggestion to the current rules.

For a custom roster, use `admin` for accounts that can vote and `student` for other accounts. Entries in the original two-column format have the `student` role.

Suggestions, votes, and approved additions use the `diskAllocated` setting and the same SQLite or PostgreSQL database as comments. With `false`, changes are shared while the server is running and clear when it restarts. The three rules from the text file are always loaded.

## Open from another device on your Wi-Fi

On the Ubuntu computer hosting the app, stop the server if it is already running. Then run `HOST=0.0.0.0 npm start` to allow connections from your local network. Run `hostname -I` in a second Ubuntu terminal to find the computer's local IP address. On your laptop or phone, join the same Wi-Fi and open that address with port 3000, for example `http://192.168.1.42:3000`.

## Where to edit

| File | Purpose |
| --- | --- |
| `public/index.html` | Calculator page |
| `public/message-board.html` | Message board page |
| `public/ground-rules.html` | Ground rules page |
| `public/styles.css` | Page styles |
| `public/calculator.js` | Calculator logic |
| `public/message-board.js` | Posting comments and displaying history |
| `public/ground-rules.js` | Displaying, suggesting, and voting on rules |
| `public/session.js` | Shared student sign-in and sign-out |
| `server.js` | HTTP server and API routes |
| `config.json` | Temporary or persistent storage for comments and rules |
| `comments-store.js` | In-memory, SQLite, and PostgreSQL storage for comments |
| `ground-rules-store.js` | Storage for rule suggestions and votes |
