# Screw Data Brokers

![Control panel screenshot](screenshots/control-panel.png)

A small service that visits public websites as made-up people with deliberately odd interests. The goal is to muddy advertising profiles; it cannot delete data or guarantee brokers use the extra activity.

## Run with Docker Compose

```sh
docker compose up -d --build
```

Open [http://localhost:6969](http://localhost:6969) to choose personas and set the interval. The page shows the active persona, elapsed run time, last completion time, and a live per-persona progress list. Checkmarks indicate completed personas. The service starts a round immediately, then repeats at the configured interval. Each selected persona visits two randomly chosen sites from its list per round. **Pause Runners** cancels browsing and leaves the control panel online; **Resume now** starts a round immediately.

The control panel binds to `127.0.0.1` and has no authentication. Do not expose port `6969` to an untrusted network.

## Customize personas

Edit `personas.json`, then rebuild:

```sh
docker compose up -d --build
```

Each persona needs a unique `id`, a Playwright device name, and a list of public `https` site URLs:

```json
{
  "id": "cloud-classifier",
  "device": "Pixel 7",
  "sites": [
    "https://www.weather.gov/jetstream/clouds",
    "https://en.wikipedia.org/wiki/Cloud"
  ]
}
```

Profiles use isolated persistent browser storage, so cookies and site storage from one synthetic persona do not mix with another. Schedule settings and profiles live in Docker volumes. Deleting volumes removes that state:

```sh
docker compose down -v
```

## Uninstall

Stop and remove the container while keeping saved profiles and settings:

```sh
docker compose down
```

Remove the container, local image, profiles, and settings:

```sh
docker compose down --rmi local -v
```

**Warning:** `-v` permanently deletes all saved persona browser profiles and schedule settings.

## Privacy and limits

- The app does not read or store your personal files, real browser data, credentials, or account data. The container has no host-home or personal-browser mounts; it does not submit forms, make purchases, or log in to accounts.
- The app persists only the interval/persona choices you set, run status and timestamps, and browser data created by its synthetic visits. Per-persona cookies, cache, and site storage stay in the `persona-data` Docker volume; settings and status stay in `settings-data`.
- Logs identify persona sessions, not visited URLs.
- Visited sites and network providers can observe the host's public IP, requests, and ordinary network metadata. They may associate that traffic with you.
- Synthetic browsing may be detectable, ignored, or attributed to the host. It is not a substitute for opt-outs or data deletion requests.
- The included personas and sites are examples. Review URLs and site terms before using or redistributing a customized list.

## Development

```sh
npm ci
npx playwright install chromium
npm run check
```

This project is an independent implementation and is not affiliated with FrankOS or any data broker.
