# Bridge — Your Campus, Connected

Bridge is a web app that puts the everyday needs of campus life in one place. Instead of hunting through WhatsApp groups, notice boards and random listings, students can find a carpool, look for a room or PG, buy and sell second-hand things, track down a laptop repair shop, and see where everything is on a map.

It started as a Front-End Engineering (FEE) course project and is still growing. Right now it runs as a React front end with a mock (in-memory) backend, and the plan is to move it onto a real database step by step. The roadmap below explains how.

**Live demo:** [fee-project-3rd-sem.vercel.app](https://fee-project-3rd-sem.vercel.app/)

---

## What you can do in Bridge

- **Landing page and dashboard** with service cards and campus events/updates
- **Login, signup and guest access** (currently demo-only, see the note under Current status)
- **Carpool:** find a ride, offer one, and edit or delete your own listings
- **Rooms & PG:** browse, search, filter, sort and paginate through listings
- **Thrift:** browse items, sell your own, and edit or delete your listings
- **Tech Fix:** search and filter repair shops
- **Campus Map:** Google Maps with markers, category filters, search, location selection and deep links
- **Light and dark theme**
- **Toast notifications** for quick feedback on actions

---

## Built with

- **React 19** and **Vite** for the front end
- **React Router 7** for navigation
- **Redux Toolkit** and the **Context API** for state
- **Axios** with **axios-mock-adapter** for the mock backend
- **Google Maps JavaScript API** for the map features
- **CSS3** for styling
- **Vercel** for hosting

---

## Getting started

You'll need Git and Node.js (with npm) installed.

```bash
# 1. Clone the repository
git clone https://github.com/GHOST4709/Project-for-FEE-2.git

# 2. Go into the React app
cd "Project-for-FEE-2/BridgeMainFinal(REACT)"

# 3. Install dependencies
npm install

# 4. Start the development server
npm run dev
```

Open the local address shown in your terminal and you're in.

### Google Maps key

The Campus Map needs a Google Maps API key. Create a `.env` file inside `BridgeMainFinal(REACT)/`, add your key there, and make sure the Maps JavaScript API (and Places, if you use search) is enabled in your Google Cloud project.

Please don't commit your `.env` file. Keep it local, and restrict your key to your own domains in the Google Cloud console.

---

## Project layout

The main application lives in `BridgeMainFinal(REACT)/`. Inside it, `src/` is organised roughly like this:

```text
src/
├── App.jsx            # Route configuration
├── main.jsx           # App entry point, providers and mock setup
├── context/           # Context providers (e.g. authentication)
├── store/             # Redux Toolkit slices for each resource
├── services/
│   ├── http.js        # Shared Axios instance
│   ├── api.js         # API wrappers for each resource
│   └── mockServer.js  # In-memory mock API
├── components/        # Reusable UI pieces
├── pages/             # Main views (carpool, thrift, map and so on)
└── hooks/             # Reusable hooks
```

The folder names may shift as the project evolves, so treat this as a quick map rather than a promise.

The repository also keeps a `ProjectWorkflow.jpeg` showing the overall workflow and a `FileStructure.txt` with the originally proposed structure. The real code has moved on a little from that proposal.

---

## Current status

Bridge works end to end as a front-end project, but a few things are worth being upfront about:

- **Data is not saved yet.** The mock server keeps everything in memory, so listings reset when you reload the page.
- **Authentication is a demo.** Login and guest access are handled in the browser for now, and are not meant for real accounts.
- **Rooms & PG, Tech Fix and the dashboard** use static data at the moment.

---

## Roadmap

The next stage is turning Bridge from a demo into something with real, persistent data. The plan, taken one phase at a time:

1. **Cloudflare foundation:** serve the React app and a small REST API (built with Hono) from Cloudflare Workers
2. **Database:** AWS RDS for MySQL in the Mumbai region, connected through Cloudflare Hyperdrive
3. **SQL migrations:** version-controlled `.sql` files so the database can be rebuilt from scratch
4. **Real authentication:** email and password registration, hashed passwords, and secure cookie-based sessions in place of the current browser-only login
5. **Moving existing modules over:** Carpool first, then Thrift, with Rooms & PG and Tech Fix later if they need to be editable
6. **Community module (new):** a Reddit-inspired, category-based space for posts, with upvotes and downvotes, Latest and Top feeds, search, reporting and admin moderation
7. **Production readiness:** tests, security review, backups, cost alerts and a safe cutover from Vercel

Nothing in this list is live yet. Cloud resources will only be set up once each step has been reviewed and approved.

---

## Conclusion

Bridge shows how a handful of everyday campus needs, like getting a ride, finding a room, selling a used book or locating a repair shop, can live together in one simple, friendly interface. Building it has been a hands-on way to put React, state management, API handling and Google Maps integration into practice, and to think about how an app grows from a front-end prototype into something with a real backend.

It isn't finished, and that's part of the point. The roadmap above is the path from a working demo to a properly persistent, secure platform, and each step is a chance to learn something new about modern web development and cloud computing.

---

## Project Links

* **GitHub Repository:** [Project-for-FEE-2](https://github.com/GHOST4709/Project-for-FEE-2)
* **Live Project:** [View the deployed application](https://fee-project-3rd-sem.vercel.app/)

---

*Developed as part of the Front-End Engineering curriculum to explore interactive web development, campus-focused features and modular application architecture.*
