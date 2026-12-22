# Parking Status

Click the glasses button to see which cars are on the driveway. Double click clears the screen,
which also clears itself after 30 seconds. Pair with `web_bridge`.

## What your website serves

`GET <your address>` over HTTPS, returning:

```json
{ "lines": ["2 cars in driveway", "Blue Civic", "Unknown vehicle"], "checked": "2026-12-22T18:42:00-05:00" }
```

- `lines`: up to five are shown; an empty list reads "No cars parked".
- `checked`: when the cameras last looked (not when the page was requested). Older than 10 minutes is marked `OLD`.
- Require `Authorization: Bearer <key>`, and answer the browser's CORS preflight:
  `Access-Control-Allow-Origin: *`, `Access-Control-Allow-Headers: Authorization`,
  and accept `OPTIONS` without the key.

The plugin must be open in the MemoMind app to receive clicks.
