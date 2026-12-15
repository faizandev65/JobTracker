# JobTracker

JobTracker is a clean, responsive, client-side SaaS-style web application for tracking job applications from initial submission through interviews and offers. Built entirely with **HTML, CSS, vanilla JavaScript (ES6+), and Tailwind CSS (via CDN)**—with zero frameworks, zero build tools, and zero backend dependencies—it works immediately by double-clicking `index.html`.

## Features

- **SaaS Layout & Navigation**: Fixed desktop sidebar and slide-over mobile/tablet drawer with view switching (`Dashboard`, `Applications`, `Kanban Board`, `Calendar & Reminders`, `Settings`), sticky top navbar, and Lucide icons.
- **Live Dashboard Stats**: Real-time summary cards for **Total Applications**, **Interviews**, **Offers**, **Rejected**, and **Success Rate (%)** (`offers / total * 100`).
- **Add & Edit Modal**: A single reusable modal for creating and editing applications (`Company`, `Role`, `Location`, `Salary`, `Job Link`, `Date Applied`, `Status`, `Notes`) with inline validation errors.
- **Custom Delete Confirmation**: Safe deletion flow using an accessible custom confirmation dialog instead of browser `alert()`/`confirm()`.
- **Combined Search, Filter & Sort**: Search by company or role as you type, filter by status (`All`, `Applied`, `Interview`, `Offer`, `Rejected`), and sort (`Newest first`, `Oldest first`, `Company A–Z`) simultaneously.
- **Data Persistence & Starter Data**: Saves applications in browser `localStorage`, pre-loading 3 sample applications on first visit so the dashboard feels ready right away.
- **Dark Mode**: Theme toggle persisted in `localStorage` with automatic system-preference fallback.
- **JSON Export & Toast Feedback**: One-click download of all stored applications as a `.json` file, plus smooth toast notifications (`Job added`, `Job updated`, `Job deleted`).
- **Keyboard & Accessibility Support**: Modals close with the `Escape` key or backdrop click, inputs have explicit labels, icon buttons include `aria-label`s, and focus styles remain visible.

## Tech Stack

- **HTML5** (semantic landmarks, accessible dialog roles, and native form inputs)
- **Tailwind CSS (CDN)** (`darkMode: 'class'`, utility-first responsive layout)
- **CSS3** (lightweight custom animations in `css/style.css`)
- **Vanilla JavaScript (ES6+)** (IIFE module pattern, `Array.prototype.map/filter/sort/find`, `localStorage`, `URL` validation)

## How to Run

1. Download or clone the `jobtrackr` folder.
2. Double-click `index.html` (or drag it into any modern web browser such as Chrome, Edge, Firefox, or Safari).
3. No `npm install`, local server, or build step is required.

## Folder Structure

```text
jobtrackr/
├── index.html          # Main markup, Tailwind CDN config, and modal templates
├── css/
│   └── style.css       # Small custom animations and line-clamp helper
├── js/
│   ├── storage.js      # All localStorage read/write logic and sample seed data
│   ├── ui.js           # All DOM rendering, HTML escaping, modals, and toasts
│   └── app.js          # Application state, validation, filtering/sorting, and event listeners
└── README.md           # Project documentation
```

## What I Learned

- **Separation of Concerns**: Splitting the codebase into `storage.js` (data), `ui.js` (DOM rendering), and `app.js` (events and state) makes each file focused and easy to explain or update without breaking other parts.
- **Event Delegation**: Instead of attaching separate click listeners to every card's Edit and Delete buttons, attaching a single listener on `#job-list` and reading `event.target.closest('button[data-action]')` keeps memory usage low and works automatically when cards re-render.
- **Preventing XSS Vulnerabilities**: Escaping all user-entered text (`escapeHtml`) and validating link protocols (`http:` / `https:`) before inserting HTML strings protects the app from malicious script injection.
- **Safe `localStorage` Handling**: Wrapping `JSON.parse()` and `localStorage.setItem()` in `try/catch` blocks—and normalizing parsed objects—prevents corrupted or blocked storage from crashing the application.
- **Declarative Array Methods**: Combining `.filter()`, `.map()`, `.sort()`, and `.find()` keeps filtering, rendering, and stats calculation concise and readable without mutating the original state array.
