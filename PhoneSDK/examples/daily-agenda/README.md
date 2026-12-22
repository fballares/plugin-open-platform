# Daily Agenda

Shows one day of events on the glasses, six per screen, with the current event boxed and a
countdown to the next one. Pair it with `web_bridge` (`com.gm.example.web-bridge`).

- Add events by hand, or import an `.ics` calendar export. There is no automatic sync:
  importing again replaces the previous import.
- Single click: next page. Double click: today / tomorrow. Head left / right: previous / next day.
- The screen is refreshed by the phone page, so it can fall behind while the App suspends it.
- Repeating events: daily, weekly, monthly and yearly rules. Other patterns are reported on import.

```sh
node tools/run-browser-studio.mjs --plugin examples/daily-agenda   # preview, from PhoneSDK/
node --test tools/test/daily-agenda.test.mjs
```
