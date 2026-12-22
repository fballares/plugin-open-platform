# Parking Status: data spec (version 1)

Your app does not send anything to the glasses. It publishes the latest status at a web address,
and the glasses plugin fetches it when you click the button.

    Cameras -> your app -> https://YOUR-SITE/parking.json <- plugin (on click) -> glasses

## Request the plugin makes

    GET https://YOUR-SITE/parking.json
    Authorization: Bearer YOUR-ACCESS-KEY

Any HTTPS address works. You type the address and key into the plugin once.

## Response

Status `200`, `Content-Type: application/json`, UTF-8.

```json
{
  "version": 1,
  "checked": "2026-12-22T18:42:00-05:00",
  "cars": [
    { "spot": "garage-left", "type": "car",   "name": "Blue Civic",  "known": true,  "since": "2026-12-22T17:05:00-05:00" },
    { "spot": "garage-right", "type": "suv",   "name": "White RAV4",  "known": true,  "since": "2026-12-22T18:10:00-05:00" },
    { "spot": "street-right", "type": "truck", "name": "grey pickup", "known": false, "since": "2026-12-22T18:36:00-05:00" }
  ]
}
```

| Field | Required | Meaning |
| --- | --- | --- |
| `version` | yes | Always `1` |
| `checked` | yes | When the cameras last successfully looked. **Not** the time of the request |
| `cars` | yes | Vehicles on the driveway now, at most 4. Empty list `[]` means no cars |
| `cars[].spot` | yes | `garage-left`, `garage-right`, `street-left` or `street-right`, with left and right as seen in the camera picture. One vehicle per spot |
| `cars[].type` | yes | `car`, `suv`, `truck` (pickup) or `van`. Picks the silhouette; anything else is drawn as a car |
| `cars[].name` | yes | What to show. Keep to about 14 characters; longer names are cut |
| `cars[].known` | yes | `true` for your household or regulars, `false` otherwise |
| `cars[].since` | no | When this car was first seen. Leave out if unknown |

Times are ISO 8601 with a time-zone offset.

## How it is shown

- A 2 x 2 grid matching the driveway, seen from the camera: street at the top, garage at the bottom.
- A spot with no vehicle is drawn as `empty`.
- Each vehicle is drawn as a silhouette of its `type`, with its name and arrival time.
- An unknown vehicle is an outline with a question mark, and the header counts unknown ones.
- `checked` 10 minutes old or more is marked `OLD`.

## Important: cameras offline

If the cameras or detection fail, do **not** send an empty `cars` list or update `checked`.
Keep the last good reply (it will show as `OLD`), or return status `503`.
Otherwise a broken camera looks like an empty driveway.

## Errors

| Status | When |
| --- | --- |
| `401` | Missing or wrong key |
| `503` | No trustworthy camera data |

The glasses show "Could not get parking status" and the status number. Reply within 5 seconds;
the plugin gives up after 8.

## Browser access (CORS)

The plugin is a web page, so your server must allow it:

- Answer `OPTIONS /parking.json` with status `204`, **without** requiring the key.
- Send these headers on every reply, including errors:

      Access-Control-Allow-Origin: *
      Access-Control-Allow-Methods: GET, OPTIONS
      Access-Control-Allow-Headers: Authorization
      Cache-Control: no-store

## Security

This reveals whether anyone is home. Use a long random key, HTTPS only, and do not put licence
plates, camera images or your street address in the reply.

## Check it

```bash
curl -i -H "Authorization: Bearer YOUR-ACCESS-KEY" https://YOUR-SITE/parking.json
curl -i -X OPTIONS https://YOUR-SITE/parking.json
```
