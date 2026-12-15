# Bridge — Your Campus, Connected

Bridge brings useful campus services into one place. Students can arrange rides, explore rooms and repair shops, trade second-hand items, find places on a campus map, and take part in a student community feed.

The application is a React single-page app with a Cloudflare Worker API. It supports an in-memory mock mode for local development and a MySQL-backed mode through Cloudflare Hyperdrive. The main application is in [`BridgeMainFinal(REACT)/`](BridgeMainFinal%28REACT%29/).

**Live application (Cloudflare Workers):** [bridge-campus.abhishek-sharma-988859.workers.dev](https://bridge-campus.abhishek-sharma-988859.workers.dev/)

## Features

- **Landing page and dashboard** with campus services and updates
- **Account access** with registration, login, logout, protected pages, and local guest access in mock mode
- **Carpool** to search and offer dated rides, manage your listings, request seats, and accept or decline ride requests
- **Rooms & PG** directory with search, filters, sorting, and pagination
- **Thrift** to browse and search listings, post items, and edit or remove your own listings
- **Tech Fix** directory with repair shop search and category filters
- **Campus Map** with Google Maps, location markers, category filters, search, and shareable query links; a styled fallback is shown when no Maps key is set
- **Community** with public browsing, categories, search, Latest and Top feeds, signed-in posts and voting, and post reports
- **Community moderation** for admins, including a report queue, post removal or restoration, and moderation history
- **Shared interface features** including light and dark themes, responsive layouts, form validation, loading and error states, retries, modals, and toast notifications

## Application flow

```mermaid
flowchart TD
    Visitor[Visitor opens Bridge] --> SPA[React app starts<br/>Router, auth, theme, toast, Redux]
    SPA --> Routes{Choose a route}
    Routes --> Public[Public routes<br/>Landing, Community, Login / Signup]
    Routes --> Gate[Protected route check]
    Gate -->|Signed in| Modules[Dashboard, Carpool, Rooms, Thrift,<br/>Tech Fix, Map, Admin Reports]
    Gate -->|Signed out| Login[Login / Signup]
    Login -->|Successful sign in| Modules

    Public --> Community[Community can be browsed publicly]
    Community -->|Post, vote, or report| AuthAction[Sign in required]

    Modules --> State[Pages and components<br/>Context + Redux state]
    AuthAction --> State
    State --> API[Axios API services]
    API --> Mode{Select data source}
    Mode -->|Local development mock| Mock[In-browser mock API<br/>seed data and temporary changes]
    Mode -->|Worker API| Worker[Cloudflare Worker<br/>Hono routes, sessions, permissions]
    Worker --> Hyperdrive[Cloudflare Hyperdrive]
    Hyperdrive --> MySQL[(MySQL database)]

    Modules -->|Map page| Maps[Google Maps JavaScript API<br/>or styled fallback map]
```

## Technology

- **Frontend:** React 19, Vite 8, React Router 7
- **State and UI:** Redux Toolkit, React Context, Axios
- **API:** Hono running in a Cloudflare Worker
- **Persistence:** MySQL through Cloudflare Hyperdrive; ordered SQL migrations in `BridgeMainFinal(REACT)/migrations/`
- **Map:** Google Maps JavaScript API, with a no-key fallback
- **Styling:** CSS

## Run locally

You'll need Git and Node.js with npm installed.

```bash
git clone https://github.com/GHOST4709/Project-for-FEE-2.git
cd "Project-for-FEE-2/BridgeMainFinal(REACT)"
npm install
npm run dev
```

Vite starts the app for local development. By default, development uses the in-browser mock API and mock authentication, so you can explore the interface without a database. Mock listing changes are temporary and reset when the app reloads. The mock login is for demonstration only; don't use a real password.

Useful scripts:

```bash
npm run dev      # Start local development
npm run build    # Build the app and Worker
npm run preview  # Preview the production build locally
```

### Environment variables

Copy `.env.example` to `.env` inside `BridgeMainFinal(REACT)/` and set values as needed. The local `.env` file is ignored by Git.

| Variable | Purpose |
| --- | --- |
| `VITE_GOOGLE_MAPS_API_KEY` | Google Maps JavaScript API key for `/map`. Leave blank to use the fallback map. Restrict the key to your domains and the APIs it needs. |
| `VITE_USE_MOCK_API` | Defaults to mock API in development. Set to `false` to send API requests to the Worker. Production builds use the Worker API. |
| `VITE_USE_MOCK_AUTH` | Keeps login local in development when mock mode is active. Worker-backed authentication uses server sessions. |
| `VITE_API_BASE_URL` | API base path; defaults to `/api`. |
| `VITE_LIVE_RESOURCES` | Optional comma-separated list of resources to send to the Worker during local development, such as `rides,thrift,rooms,shops,community`. |
| `VITE_MOCK_FAILURE_RATE` | Optional `0`–`1` mock request failure rate for exercising loading, retry, and error states. Defaults to `0`. |

## Routes

| Route | Page | Access |
| --- | --- | --- |
| `/` | Landing page | Public |
| `/login` (`?tab=signup`) | Login and registration | Public |
| `/community` | Community feed | Public to browse; sign in to post, vote, or report |
| `/dashboard` | Dashboard | Signed in |
| `/carpool` | Ride search, offers, and requests | Signed in |
| `/rooms` | Rooms & PG directory | Signed in |
| `/thrift` | Thrift listings | Signed in |
| `/fix` | Tech Fix directory | Signed in |
| `/map` | Campus map | Signed in |
| `/admin/reports` | Community moderation | Admin account |

## Project structure

```text
BridgeMainFinal(REACT)/
├── src/
│   ├── App.jsx              # Routes and page access
│   ├── main.jsx             # App entry, providers, mock API setup
│   ├── components/          # Shared UI, layouts, and feature components
│   ├── context/             # Authentication, theme, and toast state
│   ├── data/                # Seed data used by the mock app
│   ├── hooks/               # Forms, data fetching, filtering, map helpers
│   ├── pages/               # Route-level page components
│   ├── services/            # Axios clients, API wrappers, mock server
│   ├── store/               # Redux Toolkit resource slices
│   └── styles/              # Application styles
├── worker/                  # Hono API routes, auth, and database access
├── migrations/              # Ordered MySQL schema and seed migrations
├── .env.example             # Local environment variable template
├── vite.config.js           # Vite, React, and Cloudflare plugin
└── wrangler.jsonc           # Worker and SPA asset configuration
```

## Data and deployment notes

- Development defaults to mock data. Mock accounts use browser storage and mock listing changes are held in memory; they are not production authentication or persistence.
- Worker-backed accounts use password hashes and server-side sessions. Database-backed API features need a reachable MySQL database through the `HYPERDRIVE` binding and the migrations applied in numeric order. Migrations are not run automatically.
- Rooms & PG and Tech Fix are read-only directories. Dashboard updates and some page content currently come from bundled seed data.
- The live application is deployed on Cloudflare Workers. The Worker serves the React app and `/api` routes from the same origin.
- See [`BridgeMainFinal(REACT)/README.md`](BridgeMainFinal%28REACT%29/README.md) for implementation details and course topic mapping, and [`migrations/README.md`](BridgeMainFinal%28REACT%29/migrations/README.md) for database migration order.

## Project links

- [GitHub repository](https://github.com/GHOST4709/Project-for-FEE-2)
- [Live application on Cloudflare Workers](https://bridge-campus.abhishek-sharma-988859.workers.dev/)

---

Built as a Front-End Engineering course project and expanded with campus-focused features and a Worker-backed API.
