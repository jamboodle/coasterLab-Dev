# CoasterPrint Homelab

A self-hosted edition of Coaster Maker and Plaque Maker. Artwork tracing and
model geometry run in your browser. Free STL parts and coaster SVG exports
are prepared locally in the browser. The app sends generated geometry and
printer settings to your own server to assemble a 3MF or a batch ZIP, which
it returns directly without writing project files. No accounts, credit system,
subscription, database, or analytics service is required.

## Install with Docker Compose

Extract the release archive, then run these commands from its root directory:

```sh
docker compose up -d --build
```

Open <http://localhost:8080> on the server. From another computer, keep the
default loopback binding and forward the port over SSH if you already have
SSH access to the homelab:

```sh
ssh -L 8080:127.0.0.1:8080 your-user@your-homelab
```

Then open <http://localhost:8080> on your computer. To stop it, run
`docker compose down`. The first Docker build needs access to the Node base
image. The running application needs no Internet services.

## Install with Node.js

With Node.js 24 or newer installed, run `npm start` from the extracted
directory. No `npm install` is needed. It defaults to `127.0.0.1:8080`
and serves the included build.

For use on a trusted LAN, set the public browser address explicitly. For
example, if the server is at `192.168.1.20`:

```sh
HOST=0.0.0.0 PORT=8080 APP_ORIGIN=http://192.168.1.20:8080 npm start
```

With Docker, bind the published port to the LAN IP in `compose.yaml` and set
`APP_ORIGIN` to the address users will open. Use the exact origin, including
scheme and port, for a reverse proxy as well. Preserve the public Host header.
The app has no login, so restrict access to your LAN or put authentication in
front of it if you need access from elsewhere.

## Develop

The independent Git branch is `homelab`. Clone it to continue development:

```sh
git clone --branch homelab https://github.com/jamboodle/coasterLab-Dev.git coasterprint-homelab
cd coasterprint-homelab
```

The archive also contains all source files for this edition. The coaster
JavaScript source is under `src/maker/`. Run `npm run build` after editing it.
Plaque Maker sources are under `dist/plaque/`. The packaged server and 3MF
codecs are under `server/`. Run `npm test` and `npm run build:check` before
packaging. The optional browser check uses Playwright and Chromium.
