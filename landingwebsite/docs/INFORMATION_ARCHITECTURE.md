# Information Architecture

## Meta Ad Studio Marketing Site

```
Meta Ad Studio (Landing)
│
├── Marketing
│   ├── Home (/)
│   ├── Features (/features)
│   ├── Pricing (/pricing)
│   ├── About (/about)
│   └── Blog (/blog) [placeholder]
│
├── Conversion
│   ├── Contact (/contact)
│   │   ├── General message
│   │   ├── Demo request (?demo=1)
│   │   └── Waitlist
│   ├── Login (/login) → SaaS app
│   └── CTAs → SaaS /login (Start Free Trial)
│
├── Legal & Compliance
│   ├── Privacy Policy
│   ├── Terms of Service
│   └── Data Deletion (Meta requirement)
│
└── System
    ├── API: POST /api/leads
    ├── sitemap.xml
    ├── robots.txt
    └── Analytics (env-configured)
```

## Homepage section flow

1. Hero + product mockup  
2. Problem (pain points)  
3. Solution (4-step workflow)  
4. Features grid  
5. How it works  
6. Use cases  
7. Screenshots showcase  
8. Testimonials (placeholder)  
9. FAQ + schema markup  
10. CTA banner  
11. Waitlist  

## Lead types

| Type | Storage file prefix | Use case |
|------|---------------------|----------|
| `newsletter` | newsletter-*.json | Footer signup |
| `contact` | contact-*.json | Contact page |
| `demo` | demo-*.json | Demo requests |
| `waitlist` | waitlist-*.json | Early access |

Index append-only log: `data/leads/_index.jsonl`

## Navigation

**Header (sticky):** Features · Pricing · About · Contact · Blog · Log in · Start Free Trial  

**Footer:** Product links · Legal links · Newsletter · Login
