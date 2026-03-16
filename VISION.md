# PI Agent Harness — Vision & Product Concept

## The Core Idea

A **config-driven AI agent framework** where one YAML config + domain tool files = a deployed AI assistant. The harness (orchestrator, registries, auth, context management) never changes. Only the config and domain modules change per deployment.

Currently proven as a CLI agent (this repo) and a Telegram bot for franchise operations (bni-opspilot). The next evolution is a **full-stack AI-powered website backend** — an embeddable widget that replaces chatbots, form handlers, booking systems, and notification glue with a single intelligent layer.

---

## What We Have Today

### The Harness (Reusable Core)

- **Orchestrator** — frozen agentic LLM loop wrapping pi-agent-core. Injects soul, dispatches tools, manages context. Never contains domain logic.
- **Config system** — YAML-driven souls (personality/instructions), per-role tool selection, model selection, role aliases.
- **Tool framework** — factory pattern with ToolContext injection. Each tool is a function that talks to external systems. Config selects which tools are active.
- **Skill framework** — composed workflows that chain multiple tool calls. LLM decides when to invoke them.
- **Auth** — direct API key + OAuth support for 5 providers (Anthropic, OpenAI Codex, GitHub Copilot, Google Gemini, Antigravity). Auto-refresh on expiry.
- **Session persistence** — conversation history saved and restored across sessions. Context window auto-trimmed.
- **Multi-channel ready** — CLI (this repo), Telegram and WhatsApp (bni-opspilot). Architecture supports any channel that can wire to the Orchestrator.

### Proven Deployment (bni-opspilot)

- Cloudflare Workers + Durable Objects
- One DO per user session (SQLite state)
- Domain DOs for business entities (chapters, regions, launches)
- Telegram webhook gateway with streaming responses
- WhatsApp group observer (silent ingestion + @mention queries)
- React admin dashboard
- Cron-driven daily digests and proactive alerts

---

## Where We're Going

### Product: AI-Powered Website Backend

**One script tag on any website. Replaces chatbot + forms + booking + notifications + lead capture.**

The insight: most Indian SMB websites (schools, clinics, restaurants, e-commerce, local businesses) cobble together 5-7 separate SaaS tools for basic functionality — a chatbot widget, a form handler, a booking plugin, an email service, Zapier glue. None of them talk to each other. None of them are intelligent.

We replace all of it with a single AI-powered backend that:

1. **Observes** visitor behavior (page URL, dwell time, scroll depth, cart contents, stock status)
2. **Engages proactively** at the right moment based on configurable triggers
3. **Captures data** from forms, conversations, and behavioral signals — all in one place
4. **Acts** — notifies the owner on WhatsApp/Telegram, sends confirmations, follows up automatically
5. **Connects to their systems** via tools (inventory, CRM, ERP, booking, payments)

### Why This Is Different From Every Other Chatbot

| Traditional Chatbots | Our Agent |
|---|---|
| Reactive — waits for "Hi" | Proactive — engages based on behavior |
| Isolated — knows nothing about the page | Context-aware — knows URL, stock status, cart, visitor history |
| Stateless — every visit starts fresh | Remembers across visits — "welcome back, you were looking at X" |
| English-only or awkward translations | Hinglish-native — soul configured per market |
| Just chat | Full stack — forms, booking, lead capture, notifications |
| Generic FAQ bot | Connected to business systems via tools |

---

## Architecture Concept

### Layers

```
┌──────────────────────────────────────────────────┐
│              WEBSITE / APP                        │
│                                                    │
│   Lightweight JS Widget (< 5KB, one script tag)   │
│   ├─ Chat bubble (proactive + reactive)            │
│   ├─ Form interception (contact, booking, signup)  │
│   ├─ Behavioral event emitter (scroll, dwell, clicks) │
│   └─ WebSocket connection to edge                  │
└────────────────────┬─────────────────────────────┘
                     │
┌────────────────────▼─────────────────────────────┐
│           CLOUDFLARE WORKERS (Edge)               │
│                                                    │
│   Worker (thin routing shell)                      │
│   ├─ WebSocket → VisitorSession DO                 │
│   ├─ POST /api/forms/* → FormDO                    │
│   ├─ POST /api/bookings/* → BookingDO              │
│   ├─ Admin API → dashboard data                    │
│   └─ Static assets → owner dashboard               │
│                                                    │
│   Durable Objects (per-entity state)               │
│   ├─ VisitorSession DO — chat + behavior tracking  │
│   │   └─ Orchestrator (harness) → soul + tools     │
│   ├─ FormDO — all form submissions                 │
│   ├─ BookingDO — appointment slots + calendar       │
│   ├─ LeadDO — qualified leads + follow-up pipeline  │
│   └─ TenantDO — site config + analytics             │
└────────────────────┬─────────────────────────────┘
                     │
┌────────────────────▼─────────────────────────────┐
│           NOTIFICATION LAYER                       │
│                                                    │
│   ├─ WhatsApp — instant owner alerts               │
│   ├─ Telegram — team notifications                 │
│   └─ Email — visitor confirmations                  │
└────────────────────┬─────────────────────────────┘
                     │
┌────────────────────▼─────────────────────────────┐
│           CLIENT SYSTEMS (via Tools)               │
│                                                    │
│   ├─ Inventory / Stock API                         │
│   ├─ CRM / Customer database                      │
│   ├─ ERP (your existing integrations)              │
│   ├─ Payment gateway (Razorpay, Cashfree)          │
│   ├─ Booking / Calendar system                     │
│   └─ Any API the client exposes                    │
└──────────────────────────────────────────────────┘
```

### Behavioral Trigger Engine

The widget doesn't just respond — it initiates conversations based on visitor behavior. Triggers are configured per tenant in YAML:

```
Visitor lands on product page
    → stock_checker tool confirms out of stock
    → after 10 seconds dwell, agent proactively says:
      "This item is currently out of stock. Want me to
       notify you when it's back? Just share your number."
    → lead_capture tool stores phone + product interest
    → WhatsApp tool notifies shop owner of the lead
    → When restocked → restock_notify triggers WhatsApp to visitor
```

```
Parent browses school admission page > 45 seconds
    → agent says: "Admissions are open for 2026-27!
       Want me to help with the application?"
    → if parent engages → seat_availability tool checks capacity
    → form data captured in FormDO
    → school admin gets WhatsApp alert immediately
    → 24-hour DO alarm → if admin hasn't responded, reminder ping
```

```
Customer adds items to cart, idles for 2 minutes
    → agent says: "Still thinking? I can help with sizing
       or answer any questions!"
    → if customer asks about delivery → shipping_estimate tool
    → if customer mentions price → coupon_lookup tool pushes active offer
```

### Tool Integration = The Moat

The harness's tool framework is what makes this more than a chatbot. Each client's internal systems become accessible through tools:

| Client Provides | Tool Created | Widget Can Now Do |
|---|---|---|
| Inventory API + auth | `stock_checker` | "Only 3 left in your size!" |
| Order tracking API | `order_status` | "Your order shipped yesterday, arriving Tuesday" |
| CRM / customer DB | `customer_lookup` | "Welcome back Priya, your last order was 2 weeks ago" |
| Booking system | `appointment_book` | "Dr. Sharma is free at 3 PM. Shall I book?" |
| Payment gateway | `payment_link` | "Here's your payment link for ₹1,299" |
| ERP (existing work) | `invoice_lookup` | "Your last invoice was ₹45K, payment pending" |
| Shipping API | `track_shipment` | "Your package is in Bangalore hub, 1 day away" |
| Loyalty system | `points_balance` | "You have 2,400 points — ₹240 off your next order" |
| Razorpay / Cashfree | `refund_initiate` | "Refund initiated, you'll see it in 3-5 days" |
| Google Calendar | `slot_finder` | "Next available demo slot is Thursday 11 AM" |
| WhatsApp Business API | `whatsapp_send` | Captures lead on web → continues on WhatsApp |

Each tool is a factory function. Client gives API credentials, we write the tool, register it, add to their YAML. One hour of work per integration, reusable across all clients in that vertical.

---

## Target Verticals

### E-commerce / D2C

- Out of stock → capture lead for restock notification
- Cart abandonment nudge with contextual help
- Order tracking without "where is my order" emails
- Proactive offer/coupon push based on browsing behavior
- Size/compatibility questions answered from product data
- Returns and refund initiation directly in chat

### Schools & Colleges

- Admission enquiry capture with instant WhatsApp notification to office
- Fee structure questions answered from data
- Seat availability checks in real time
- Event registration (annual day, PTM, sports day)
- Parent communication — results, notices, reminders
- Job application capture for teaching positions

### Clinics & Hospitals

- Appointment booking with real-time slot availability
- Doctor profile questions answered contextually
- Lab report queries connected to hospital system
- Health package promotions based on page interest
- Follow-up reminders via WhatsApp
- Emergency contact capture

### Restaurants & Cloud Kitchens

- Menu questions and recommendations based on time of day
- Order placement connected to POS
- Table reservation with capacity awareness
- Catering enquiry capture
- Loyalty points and repeat customer recognition

### Real Estate

- Property interest capture with specific unit/plot details
- Site visit scheduling connected to sales calendar
- EMI/loan eligibility checks
- Multiple property comparison assistance
- Returning visitor recognition — "still interested in that 2BHK in Whitefield?"

### SaaS / B2B Websites

- Pricing page engagement → offer demo/trial
- Documentation help — answer integration questions
- Feature comparison with competitors
- Free trial signup with onboarding guidance
- Support ticket creation connected to internal systems

### Local Services (Salons, Gyms, Coaching Centers)

- Appointment/class booking
- Package/membership enquiry and pricing
- Batch/schedule availability
- Trial class registration
- Renewal reminders for existing members

---

## Why Cloudflare Workers + DOs

| Requirement | How CF Solves It |
|---|---|
| Low latency globally | Workers run at 300+ edge locations, < 50ms |
| Per-visitor state | One DO per visitor — full session history in SQLite |
| Persistent memory | DO storage survives across visits — "you came 3 times this week" |
| Cheap at scale | Haiku for widget chat = fractions of a cent per conversation |
| WebSocket support | DO hibernatable WebSockets — thousands concurrent, near-zero idle cost |
| Multi-tenant isolation | Each tenant's config, secrets, and data fully isolated |
| No server management | Serverless — scales to zero, scales to millions |
| Form handling | Worker routes handle POST submissions natively |
| Cron / scheduled jobs | Workers cron triggers for follow-ups, reminders, digests |

---

## Business Model

### "Intercom for India" — AI-native, full-stack, Indian pricing

| Tier | Price | Includes |
|------|-------|----------|
| **Starter** | ₹999/mo | Chat widget + 1 soul + contact form capture + 500 conversations + WhatsApp alerts |
| **Growth** | ₹2,999/mo | Behavioral triggers + lead capture + booking + 2,000 conversations + dashboard |
| **Pro** | ₹7,999/mo | Custom tool integrations (ERP/CRM) + analytics + unlimited conversations |
| **Enterprise** | Custom | Multi-location + custom DOs + dedicated support |

### What they pay today vs what we charge

| Tool | Monthly Cost | Our Replacement |
|------|-------------|-----------------|
| Tidio / Tawk.to (chatbot) | ₹1,500 | Included + AI-powered |
| Formspree / Typeform (forms) | ₹800 | Included |
| Calendly (booking) | ₹1,200 | Included |
| Mailchimp (newsletter/email) | ₹800 | Included |
| Zapier (glue between tools) | ₹1,600 | Not needed |
| **Total** | **₹5,900/mo** | **₹1,999-2,999/mo** |

One product, one price, replaces five tools. Smarter than all of them because the AI sees chat + forms + bookings + behavior in one place.

### Revenue scaling

- 100 Starter clients = ₹1L/mo
- 100 Growth clients = ₹3L/mo
- 50 Pro clients = ₹4L/mo
- Combined = ₹8L/mo (~$9,600/mo) with minimal marginal cost per client

Each new client in a proven vertical is a YAML file + maybe one new tool. Onboarding time: hours, not weeks.

---

## Competitive Landscape

| Player | What They Do | What They Don't Do |
|---|---|---|
| **Intercom** | Great chat + support | $39+/seat, no Indian language, no forms, no proactive triggers |
| **Tidio** | Cheap chatbot | Rule-based, no AI intelligence, no system integration |
| **Tawk.to** | Free live chat | Needs humans online, no AI, no forms |
| **Freshchat** | Good for support teams | Enterprise-focused, complex setup, not for SMB websites |
| **Kommunicate** | AI chatbot | No behavioral triggers, no form replacement, no full-stack |
| **Yellow.ai** | Enterprise conversational AI | Way too complex and expensive for SMBs |
| **Us** | AI agent + forms + booking + triggers + system integration | All-in-one, Indian pricing, Hinglish-native |

The gap: nobody offers **proactive AI + form handling + booking + system integration** as a single embeddable product at SMB pricing for the Indian market.

---

## Voice-First: The Adoption Unlock

Indian SMB owners prefer voice over typing. The widget and WhatsApp channels both support voice:

- Visitor sends voice note on WhatsApp → Whisper transcription tool → agent processes → responds in text
- Owner gets WhatsApp voice summary of daily leads instead of reading a dashboard
- "Aaj kitne leads aaye?" (How many leads today?) → agent queries LeadDO → responds in Hinglish

A Hinglish soul personality is not a feature — it's the difference between adoption and abandonment for this market.

---

## Implementation Phases

### Phase 1: Chat Widget + Behavioral Triggers
- JS widget with WebSocket to Worker
- VisitorSession DO with behavior tracking
- Trigger engine (dwell time, page pattern, scroll depth)
- Proactive messaging based on YAML-configured triggers
- Basic lead capture (name, phone, email)

### Phase 2: Full Form Backend
- FormDO for contact/enquiry form submissions
- BookingDO for appointment scheduling
- WhatsApp/Telegram notifications to business owner
- Auto-reply to visitor (email/WhatsApp)
- Owner dashboard for submissions and conversations

### Phase 3: System Integration
- Tool framework for connecting client APIs
- Stock checker, order status, customer lookup patterns
- Payment link generation
- Standard tool library for common verticals (e-commerce, healthcare, education)

### Phase 4: Intelligence Layer
- Cross-visit visitor recognition and memory
- Lead scoring based on behavior + conversation
- Automated follow-up sequences via WhatsApp
- Analytics and conversion tracking
- A/B testing on trigger configurations

### Phase 5: Scale
- Self-serve onboarding portal
- Template marketplace (vertical-specific configs + tools)
- Partner program for web agencies
- Multi-language soul library

---

## Key Principles

1. **One script tag** — the entire product is embeddable with a single line of HTML. No complex setup.
2. **WhatsApp is the notification layer** — Indian businesses live on WhatsApp. Every event reaches the owner there.
3. **Config-driven, not code-driven** — new clients are YAML files, not engineering projects.
4. **Tools are the moat** — every integration we build for one client is reusable across the vertical.
5. **Proactive over reactive** — the agent initiates at the right moment, doesn't wait to be asked.
6. **Hinglish-native** — not translated English, genuinely natural Indian communication.
7. **Replace, don't add** — we're not another tool in the stack, we're the replacement for the stack.

---

## References

- **FRAMEWORK-GUIDE.md** — harness architecture, what changes vs what stays, how to deploy for new clients
- **GUIDE.md** — auth setup, models, tools, skills, CLI usage
- **CLAUDE.md** — Claude Code context for working with this codebase
- **bni-opspilot** — production reference implementation (Cloudflare Workers + DOs + Telegram)
