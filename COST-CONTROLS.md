# Cost Controls

Our main services are Neon, Vercel, Vercel Blob, Pwned Passwords, and Claude.

On free plans, Neon provides 1 GB storage and 100 CU-hours per project per month. Vercel Hobby includes 1 million function invocations and 4 CPU-hours per month. Blob includes 1 GB storage and 10 GB transfer. Claude has subscription usage limits, and Pwned Passwords is free.

We have implemented several controls:
- Events: creation limits, import caps, and paginated event lists (#76, #91).
- Marketplace: photo upload limits, memory caps, and grid limits.
- Rideshare: usage limits (#87).
- Authentication: form length restrictions.

Authentication rate limits are still pending (#89). These will help prevent abuse and excessive Pwned Passwords requests.

Claude only runs offline for course processing, so website users cannot trigger AI costs.

We plan to monitor Neon and Vercel usage and enable spending alerts where supported.
