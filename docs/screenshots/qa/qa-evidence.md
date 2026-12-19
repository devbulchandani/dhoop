# Dhoop — live browser QA evidence

- **Result:** PASS
- **Base URL:** https://iwnn62f6llwzqfbogfx4kpohqu0hzdyx.lambda-url.ap-south-1.on.aws
- **Started / finished (UTC):** 2026-12-19T18:53:09.523Z → 2026-12-19T18:55:05.263Z
- **Browser:** Chrome 159.0.8154.108 (headless: true) · playwright-core 1.66.1 · Node v26.7.0
- **Checks:** 187/187 passed · **Advisories:** 0 · **Failed assertions / phase errors:** 0

## Phases

| Phase | Status | Duration (ms) | Error |
|---|---|---|---|
| desktop-initial | completed | 3052 |  |
| desktop-winter-compare | completed | 35864 |  |
| date-recalculation | completed | 29679 |  |
| mobile-390 | completed | 7228 |  |
| mobile-360 | completed | 3328 |  |
| add-north-test | completed | 4225 |  |
| delete-north-test | completed | 6252 |  |
| edit-east-balcony | completed | 15963 |  |
| a11y-keyboard | completed | 6667 |  |

## Value summary

```json
{
  "result": "pass",
  "checks": {
    "total": 187,
    "passed": 187,
    "failed": 0,
    "advisories": 0
  },
  "eastWinter": {
    "ui": {
      "status": "Sun is down",
      "advice": "Sun is down. First sun window: 10:39 AM–12:24 PM.",
      "totalText": "1 h 45 min of direct sun",
      "totalMinutes": 105,
      "longestText": "Longest window 10:39 AM – 12:24 PM · 1 h 45 min",
      "longestMinutes": 105,
      "windowsText": "10:39 AM – 12:24 PM · 1 h 45 min",
      "windowsRows": {
        "count": 1,
        "mode": "semantic-rows",
        "sample": [
          "10:39 AM – 12:24 PM · 1 h 45 min"
        ]
      },
      "dateValue": "2026-12-20"
    },
    "server": {
      "totalSunMinutes": 104.5,
      "longestWindow": {
        "start": "2026-12-20T05:09:49.687Z",
        "end": "2026-12-20T06:54:19.687Z",
        "durationMinutes": 104.5
      },
      "intervals": [
        {
          "start": "2026-12-20T05:09:49.687Z",
          "end": "2026-12-20T06:54:19.687Z",
          "durationMinutes": 104.5
        }
      ],
      "solarNoonLocal": "12:24 PM",
      "sunriseLocal": "7:15 AM",
      "sunsetLocal": "5:33 PM",
      "obstructionElevationDeg": 33.69,
      "skyPathMaxAltitudeDeg": 39.649,
      "skyPathAltitudeAtSolarNoonDeg": {
        "at": "2026-12-20T06:50:00.000Z",
        "altitudeDeg": 39.649,
        "azimuthDeg": 178.711,
        "state": "sun"
      }
    }
  },
  "westWinter": {
    "ui": {
      "status": "Sun is down",
      "advice": "Sun is down. First sun window: 12:24 PM–2:08 PM.",
      "totalText": "1 h 45 min of direct sun",
      "totalMinutes": 105,
      "longestText": "Longest window 12:24 PM – 2:08 PM · 1 h 45 min",
      "longestMinutes": 105,
      "windowsText": "12:24 PM – 2:08 PM · 1 h 45 min",
      "windowsRows": {
        "count": 1,
        "mode": "semantic-rows",
        "sample": [
          "12:24 PM – 2:08 PM · 1 h 45 min"
        ]
      },
      "dateValue": "2026-12-20"
    },
    "server": {
      "totalSunMinutes": 104.49,
      "longestWindow": {
        "start": "2026-12-20T06:54:19.687Z",
        "end": "2026-12-20T08:38:48.984Z",
        "durationMinutes": 104.49
      },
      "intervals": [
        {
          "start": "2026-12-20T06:54:19.687Z",
          "end": "2026-12-20T08:38:48.984Z",
          "durationMinutes": 104.49
        }
      ],
      "solarNoonLocal": "12:24 PM",
      "sunriseLocal": "7:15 AM",
      "sunsetLocal": "5:33 PM",
      "obstructionElevationDeg": 33.69,
      "skyPathMaxAltitudeDeg": 39.649,
      "skyPathAltitudeAtSolarNoonDeg": {
        "at": "2026-12-20T06:50:00.000Z",
        "altitudeDeg": 39.649,
        "azimuthDeg": 178.711,
        "state": "shade"
      }
    }
  },
  "eastSummer": {
    "ui": {
      "status": "Sun on this date",
      "advice": "Best window on Mon, 21 Jun: 8:17 AM–12:28 PM (4 h 11 min).",
      "totalText": "4 h 11 min of direct sun",
      "totalMinutes": 251,
      "longestText": "Longest window 8:17 AM – 12:28 PM · 4 h 11 min",
      "longestMinutes": 251,
      "windowsText": "8:17 AM – 12:28 PM · 4 h 11 min",
      "windowsRows": {
        "count": 1,
        "mode": "semantic-rows",
        "sample": [
          "8:17 AM – 12:28 PM · 4 h 11 min"
        ]
      },
      "dateValue": "2027-06-21"
    },
    "server": {
      "totalSunMinutes": 251.02,
      "longestWindow": {
        "start": "2027-06-21T02:47:33.984Z",
        "end": "2027-06-21T06:58:34.921Z",
        "durationMinutes": 251.02
      },
      "intervals": [
        {
          "start": "2027-06-21T02:47:33.984Z",
          "end": "2027-06-21T06:58:34.921Z",
          "durationMinutes": 251.02
        }
      ],
      "solarNoonLocal": "12:28 PM",
      "sunriseLocal": "5:37 AM",
      "sunsetLocal": "7:19 PM",
      "obstructionElevationDeg": 33.69,
      "skyPathMaxAltitudeDeg": 86.51,
      "skyPathAltitudeAtSolarNoonDeg": {
        "at": "2027-06-21T07:00:00.000Z",
        "altitudeDeg": 86.51,
        "azimuthDeg": 185.361,
        "state": "shade"
      }
    }
  },
  "westSummer": {
    "ui": {
      "status": "Sun on this date",
      "advice": "Best window on Mon, 21 Jun: 12:28 PM–4:39 PM (4 h 11 min).",
      "totalText": "4 h 11 min of direct sun",
      "totalMinutes": 251,
      "longestText": "Longest window 12:28 PM – 4:39 PM · 4 h 11 min",
      "longestMinutes": 251,
      "windowsText": "12:28 PM – 4:39 PM · 4 h 11 min",
      "windowsRows": {
        "count": 1,
        "mode": "semantic-rows",
        "sample": [
          "12:28 PM – 4:39 PM · 4 h 11 min"
        ]
      },
      "dateValue": "2027-06-21"
    },
    "server": {
      "totalSunMinutes": 251.02,
      "longestWindow": {
        "start": "2027-06-21T06:58:34.921Z",
        "end": "2027-06-21T11:09:35.859Z",
        "durationMinutes": 251.02
      },
      "intervals": [
        {
          "start": "2027-06-21T06:58:34.921Z",
          "end": "2027-06-21T11:09:35.859Z",
          "durationMinutes": 251.02
        }
      ],
      "solarNoonLocal": "12:28 PM",
      "sunriseLocal": "5:37 AM",
      "sunsetLocal": "7:19 PM",
      "obstructionElevationDeg": 33.69,
      "skyPathMaxAltitudeDeg": 86.51,
      "skyPathAltitudeAtSolarNoonDeg": {
        "at": "2027-06-21T07:00:00.000Z",
        "altitudeDeg": 86.51,
        "azimuthDeg": 185.361,
        "state": "sun"
      }
    }
  },
  "northTest": {
    "spotId": "1461740a-5dd2-49f9-8ded-590af1edaddd",
    "ui": {
      "status": "Sun is down",
      "advice": "No direct sun reaches this spot on Sun, 20 Dec. Try a south- or west-facing spot or lower the obstruction.",
      "totalText": "0 min of direct sun",
      "totalMinutes": 0,
      "longestText": "No sun window",
      "windowsText": "No direct sun windows on this date. The sun stays below the horizon, or this spot’s facing and the wall opposite keep direct sun off it all day. The dashed parts of the sky path show that daylight.",
      "windowsRows": {
        "count": 0,
        "mode": "empty-state",
        "sample": [],
        "emptyText": "No direct sun windows on this date. The sun stays below the horizon, or this spot’s facing and the wall opposite keep direct sun off it all day. The dashed part"
      },
      "dateValue": "2026-12-20"
    },
    "previewText": "Preview for Sun, 20 Dec 2026: 0 min of direct sun. LIVE PREVIEW Sun, 20 Dec 2026 · IST LIVE 0 min of direct sun No direct sun on this date. OPPOSITE WALL 26.6° above horizon LONGEST WINDOW No sun window WINDOWS 0 windows Preview only — your draft isn’t saved yet. Uses the date selected in the header.",
    "savedSpot": {
      "facingAzimuthDeg": 0,
      "obstructionDistanceM": 10,
      "obstructionHeightM": 5,
      "latitude": 26.9124,
      "longitude": 75.7873,
      "timezone": "Asia/Kolkata",
      "cityLabel": "Jaipur"
    },
    "server": {
      "totalSunMinutes": 0,
      "longestWindow": null,
      "intervals": [],
      "solarNoonLocal": "12:24 PM",
      "sunriseLocal": "7:15 AM",
      "sunsetLocal": "5:33 PM",
      "obstructionElevationDeg": 26.565,
      "skyPathMaxAltitudeDeg": 39.649,
      "skyPathAltitudeAtSolarNoonDeg": {
        "at": "2026-12-20T06:50:00.000Z",
        "altitudeDeg": 39.649,
        "azimuthDeg": 178.711,
        "state": "shade"
      }
    }
  },
  "eastEdit": {
    "baselineMinutes": 105,
    "previewBefore": "Preview for Sun, 20 Dec 2026: 1 h 45 min of direct sun. LIVE PREVIEW Sun, 20 Dec 2026 · IST LIVE 1 h 45 min of direct sun 10:39 AM – 12:24 PM · 1 h 45 min OPPOSITE WALL 33.7° above horizon LONGEST WINDOW 1 h 45 min WINDOWS 1 window Preview only — your draft isn’t saved yet. Uses the date selected in the header.",
    "previewAfter": "Preview for Sun, 20 Dec 2026: 0 min of direct sun. LIVE PREVIEW Sun, 20 Dec 2026 · IST LIVE 0 min of direct sun No direct sun on this date. OPPOSITE WALL 65.8° above horizon LONGEST WINDOW No sun window WINDOWS 0 windows Preview only — your draft isn’t saved yet. Uses the date selected in the header.",
    "postEdit": {
      "status": "Sun is down",
      "advice": "No direct sun reaches this spot on Sun, 20 Dec. Try a south- or west-facing spot or lower the obstruction.",
      "totalText": "0 min of direct sun",
      "totalMinutes": 0,
      "longestText": "No sun window",
      "windowsText": "No direct sun windows on this date. The sun stays below the horizon, or this spot’s facing and the wall opposite keep direct sun off it all day. The dashed parts of the sky path show that daylight.",
      "windowsRows": {
        "count": 0,
        "mode": "empty-state",
        "sample": [],
        "emptyText": "No direct sun windows on this date. The sun stays below the horizon, or this spot’s facing and the wall opposite keep direct sun off it all day. The dashed part"
      },
      "dateValue": "2026-12-20"
    },
    "postReload": {
      "status": "Sun is down",
      "advice": "No direct sun reaches this spot on Sun, 20 Dec. Try a south- or west-facing spot or lower the obstruction.",
      "totalText": "0 min of direct sun",
      "totalMinutes": 0,
      "windowsText": "No direct sun windows on this date. The sun stays below the horizon, or this spot’s facing and the wall opposite keep direct sun off it all day. The dashed parts of the sky path show that daylight.",
      "windowsRows": {
        "count": 0,
        "mode": "empty-state",
        "sample": [],
        "emptyText": "No direct sun windows on this date. The sun stays below the horizon, or this spot’s facing and the wall opposite keep direct sun off it all day. The dashed part"
      }
    },
    "restored": {
      "status": "Sun is down",
      "advice": "Sun is down. First sun window: 10:39 AM–12:24 PM.",
      "totalText": "1 h 45 min of direct sun",
      "totalMinutes": 105,
      "windowsText": "10:39 AM – 12:24 PM · 1 h 45 min",
      "windowsRows": {
        "count": 1,
        "mode": "semantic-rows",
        "sample": [
          "10:39 AM – 12:24 PM · 1 h 45 min"
        ]
      }
    },
    "editedSpot": {
      "apiPostEdit": {
        "date": "2026-12-20",
        "timezone": "Asia/Kolkata",
        "computedAt": "2026-12-19T18:54:47.743Z",
        "sunrise": "2026-12-20T01:45:02.577Z",
        "sunset": "2026-12-20T12:03:36.327Z",
        "solarNoon": "2026-12-20T06:54:19.232Z",
        "daylightMinutes": 618.56,
        "obstructionElevationDeg": 65.772,
        "totalSunMinutes": 0,
        "longestWindow": null,
        "intervals": [],
        "advice": "No direct sun reaches this spot on Sun, 20 Dec. Try a south- or west-facing spot or lower the obstruction.",
        "current": {
          "at": "2026-12-19T18:54:47.743Z",
          "state": "down",
          "altitudeDeg": -86.505,
          "azimuthDeg": 2.69,
          "nextTransitionAt": "2026-12-20T01:45:02.577Z",
          "nextTransitionTo": "shade",
          "message": "No direct sun reaches this spot on Sun, 20 Dec. Try a south- or west-facing spot or lower the obstruction."
        },
        "skyPathCount": 146,
        "skyPathMaxAltitudeDeg": 39.649,
        "skyPathAltitudeAtSolarNoonDeg": {
          "at": "2026-12-20T06:50:00.000Z",
          "altitudeDeg": 39.649,
          "azimuthDeg": 178.711,
          "state": "shade"
        }
      },
      "apiPostReload": {
        "date": "2026-12-20",
        "timezone": "Asia/Kolkata",
        "computedAt": "2026-12-19T18:54:53.021Z",
        "sunrise": "2026-12-20T01:45:02.577Z",
        "sunset": "2026-12-20T12:03:36.327Z",
        "solarNoon": "2026-12-20T06:54:19.232Z",
        "daylightMinutes": 618.56,
        "obstructionElevationDeg": 65.772,
        "totalSunMinutes": 0,
        "longestWindow": null,
        "intervals": [],
        "advice": "No direct sun reaches this spot on Sun, 20 Dec. Try a south- or west-facing spot or lower the obstruction.",
        "current": {
          "at": "2026-12-19T18:54:53.021Z",
          "state": "down",
          "altitudeDeg": -86.504,
          "azimuthDeg": 3.02,
          "nextTransitionAt": "2026-12-20T01:45:02.577Z",
          "nextTransitionTo": "shade",
          "message": "No direct sun reaches this spot on Sun, 20 Dec. Try a south- or west-facing spot or lower the obstruction."
        },
        "skyPathCount": 146,
        "skyPathMaxAltitudeDeg": 39.649,
        "skyPathAltitudeAtSolarNoonDeg": {
          "at": "2026-12-20T06:50:00.000Z",
          "altitudeDeg": 39.649,
          "azimuthDeg": 178.711,
          "state": "shade"
        }
      },
      "apiRestored": {
        "date": "2026-12-20",
        "timezone": "Asia/Kolkata",
        "computedAt": "2026-12-19T18:54:57.749Z",
        "sunrise": "2026-12-20T01:45:02.577Z",
        "sunset": "2026-12-20T12:03:36.327Z",
        "solarNoon": "2026-12-20T06:54:19.232Z",
        "daylightMinutes": 618.56,
        "obstructionElevationDeg": 33.69,
        "totalSunMinutes": 104.5,
        "longestWindow": {
          "start": "2026-12-20T05:09:49.687Z",
          "end": "2026-12-20T06:54:19.687Z",
          "durationMinutes": 104.5
        },
        "intervals": [
          {
            "start": "2026-12-20T05:09:49.687Z",
            "end": "2026-12-20T06:54:19.687Z",
            "durationMinutes": 104.5
          }
        ],
        "advice": "Sun is down. First sun window: 10:39 AM–12:24 PM.",
        "current": {
          "at": "2026-12-19T18:54:57.749Z",
          "state": "down",
          "altitudeDeg": -86.503,
          "azimuthDeg": 3.316,
          "nextTransitionAt": "2026-12-20T01:45:02.577Z",
          "nextTransitionTo": "shade",
          "message": "Sun is down. First sun window: 10:39 AM–12:24 PM."
        },
        "skyPathCount": 146,
        "skyPathMaxAltitudeDeg": 39.649,
        "skyPathAltitudeAtSolarNoonDeg": {
          "at": "2026-12-20T06:50:00.000Z",
          "altitudeDeg": 39.649,
          "azimuthDeg": 178.711,
          "state": "sun"
        }
      }
    }
  },
  "compare": {
    "a": {
      "label": "East balcony",
      "tag": "select",
      "value": "d1e3b64d-8f33-4bd1-819b-0b6dd4323778",
      "fields": {
        "compare-status": {
          "exists": true,
          "visible": true,
          "text": "Sun is down"
        },
        "compare-total": {
          "exists": true,
          "visible": true,
          "text": "1 h 45 min of direct sun"
        },
        "compare-longest": {
          "exists": true,
          "visible": true,
          "text": "10:39 AM – 12:24 PM · 1 h 45 min"
        },
        "compare-windows": {
          "exists": true,
          "visible": true,
          "text": "10:39 AM – 12:24 PM · 1 h 45 min"
        }
      },
      "bar": {
        "tag": "div",
        "role": null,
        "width": 425,
        "height": 10,
        "parentWidth": 427,
        "parentTag": "div",
        "parentDisplay": "block",
        "childCount": 0,
        "mode": "fill-in-parent",
        "fillWidth": 425,
        "trackWidth": 427,
        "fraction": 0.995,
        "inlineWidth": "100%",
        "ariaValueNow": null,
        "ariaValueMax": null,
        "background": "rgba(0, 0, 0, 0)",
        "exists": true,
        "visible": true
      }
    },
    "b": {
      "label": "West balcony",
      "tag": "select",
      "value": "ae5d4e7d-b9ea-4c27-ba2e-64f3e09ab247",
      "fields": {
        "compare-status": {
          "exists": true,
          "visible": true,
          "text": "Sun is down"
        },
        "compare-total": {
          "exists": true,
          "visible": true,
          "text": "1 h 45 min of direct sun"
        },
        "compare-longest": {
          "exists": true,
          "visible": true,
          "text": "12:24 PM – 2:08 PM · 1 h 45 min"
        },
        "compare-windows": {
          "exists": true,
          "visible": true,
          "text": "12:24 PM – 2:08 PM · 1 h 45 min"
        }
      },
      "bar": {
        "tag": "div",
        "role": null,
        "width": 425,
        "height": 10,
        "parentWidth": 427,
        "parentTag": "div",
        "parentDisplay": "block",
        "childCount": 0,
        "mode": "fill-in-parent",
        "fillWidth": 425,
        "trackWidth": 427,
        "fraction": 0.995,
        "inlineWidth": "99.99%",
        "ariaValueNow": null,
        "ariaValueMax": null,
        "background": "rgba(0, 0, 0, 0)",
        "exists": true,
        "visible": true
      }
    },
    "totalA": 105,
    "totalB": 105
  },
  "screenshots": [
    {
      "file": "docs/screenshots/desktop-home.png",
      "width": 1440,
      "height": 900,
      "bytes": 245668
    },
    {
      "file": "docs/screenshots/sky-chart.png",
      "width": 528,
      "height": 442,
      "bytes": 33465
    },
    {
      "file": "docs/screenshots/compare.png",
      "width": 944,
      "height": 587,
      "bytes": 72134
    },
    {
      "file": "docs/screenshots/mobile-home.png",
      "width": 390,
      "height": 844,
      "bytes": 129137
    },
    {
      "file": "qa-artifacts/mobile-360.png",
      "width": 360,
      "height": 800,
      "bytes": 123582
    }
  ],
  "cleanup": {
    "at": "2026-12-19T18:55:04.368Z",
    "deletedNorth": [],
    "restoredEast": {
      "spotId": "d1e3b64d-8f33-4bd1-819b-0b6dd4323778",
      "alreadyBaseline": true
    },
    "finalSpots": [
      {
        "spotId": "d1e3b64d-8f33-4bd1-819b-0b6dd4323778",
        "name": "East balcony",
        "facingAzimuthDeg": 90,
        "obstructionDistanceM": 18,
        "obstructionHeightM": 12
      },
      {
        "spotId": "ae5d4e7d-b9ea-4c27-ba2e-64f3e09ab247",
        "name": "West balcony",
        "facingAzimuthDeg": 270,
        "obstructionDistanceM": 18,
        "obstructionHeightM": 12
      }
    ],
    "errors": [],
    "notes": [
      "final spot names: East balcony, West balcony"
    ]
  }
}
```

## Screenshots

| File | Width | Height | Bytes |
|---|---|---|---|
| [docs/screenshots/desktop-home.png](../desktop-home.png) | 1440 | 900 | 245668 |
| [docs/screenshots/sky-chart.png](../sky-chart.png) | 528 | 442 | 33465 |
| [docs/screenshots/compare.png](../compare.png) | 944 | 587 | 72134 |
| [docs/screenshots/mobile-home.png](../mobile-home.png) | 390 | 844 | 129137 |
| [qa-artifacts/mobile-360.png](../mobile-360.png) | 360 | 800 | 123582 |

## Failed checks

None.

## Phase errors

None.

## Advisories / manual review notes

None.

## Recorded values (JSON)

```json
{
  "initialFirstLoadVisible": {
    "status-band": true,
    "status-heading": true,
    "advice-text": true,
    "total-sun": true,
    "longest-window": true,
    "sun-windows": true,
    "sky-chart": true,
    "day-timeline": true
  },
  "initialLoad": {
    "initialDate": "2026-12-20",
    "todayIST": "2026-12-20",
    "isToday": true,
    "firstLoad": {
      "status-band": true,
      "status-heading": true,
      "advice-text": true,
      "total-sun": true,
      "longest-window": true,
      "sun-windows": true,
      "sky-chart": true,
      "day-timeline": true
    }
  },
  "initialTodayStatus": {
    "heading": "Sun is down",
    "markerVisible": true
  },
  "dateSetWinter": {
    "changed": false,
    "status": null,
    "value": "2026-12-20",
    "from": "2026-12-20"
  },
  "winterEastUi": {
    "status": "Sun is down",
    "advice": "Sun is down. First sun window: 10:39 AM–12:24 PM.",
    "totalText": "1 h 45 min of direct sun",
    "totalMinutes": 105,
    "longestText": "Longest window 10:39 AM – 12:24 PM · 1 h 45 min",
    "longestMinutes": 105,
    "windowsText": "10:39 AM – 12:24 PM · 1 h 45 min",
    "windowsRows": {
      "count": 1,
      "mode": "semantic-rows",
      "sample": [
        "10:39 AM – 12:24 PM · 1 h 45 min"
      ]
    },
    "dateValue": "2026-12-20"
  },
  "winterEastServer": {
    "date": "2026-12-20",
    "timezone": "Asia/Kolkata",
    "computedAt": "2026-12-19T18:53:17.948Z",
    "sunrise": "2026-12-20T01:45:02.577Z",
    "sunset": "2026-12-20T12:03:36.327Z",
    "solarNoon": "2026-12-20T06:54:19.232Z",
    "daylightMinutes": 618.56,
    "obstructionElevationDeg": 33.69,
    "totalSunMinutes": 104.5,
    "longestWindow": {
      "start": "2026-12-20T05:09:49.687Z",
      "end": "2026-12-20T06:54:19.687Z",
      "durationMinutes": 104.5
    },
    "intervals": [
      {
        "start": "2026-12-20T05:09:49.687Z",
        "end": "2026-12-20T06:54:19.687Z",
        "durationMinutes": 104.5
      }
    ],
    "advice": "Sun is down. First sun window: 10:39 AM–12:24 PM.",
    "current": {
      "at": "2026-12-19T18:53:17.948Z",
      "state": "down",
      "altitudeDeg": -86.504,
      "azimuthDeg": 357.059,
      "nextTransitionAt": "2026-12-20T01:45:02.577Z",
      "nextTransitionTo": "shade",
      "message": "Sun is down. First sun window: 10:39 AM–12:24 PM."
    },
    "skyPathCount": 146,
    "skyPathMaxAltitudeDeg": 39.649,
    "skyPathAltitudeAtSolarNoonDeg": {
      "at": "2026-12-20T06:50:00.000Z",
      "altitudeDeg": 39.649,
      "azimuthDeg": 178.711,
      "state": "sun"
    }
  },
  "eastChartSig": {
    "testid": "sky-chart",
    "htmlLength": 5893,
    "htmlHash": "5bfcfcd1",
    "shapeCount": 20,
    "pathLength": 287.1,
    "bars": [],
    "textLength": 0
  },
  "eastTimelineSig": {
    "testid": "day-timeline",
    "htmlLength": 3248,
    "htmlHash": "9fa60305",
    "shapeCount": 17,
    "pathLength": 22.4,
    "bars": [],
    "textLength": 0
  },
  "winterWestServer": {
    "date": "2026-12-20",
    "timezone": "Asia/Kolkata",
    "computedAt": "2026-12-19T18:53:18.052Z",
    "sunrise": "2026-12-20T01:45:02.577Z",
    "sunset": "2026-12-20T12:03:36.327Z",
    "solarNoon": "2026-12-20T06:54:19.232Z",
    "daylightMinutes": 618.56,
    "obstructionElevationDeg": 33.69,
    "totalSunMinutes": 104.49,
    "longestWindow": {
      "start": "2026-12-20T06:54:19.687Z",
      "end": "2026-12-20T08:38:48.984Z",
      "durationMinutes": 104.49
    },
    "intervals": [
      {
        "start": "2026-12-20T06:54:19.687Z",
        "end": "2026-12-20T08:38:48.984Z",
        "durationMinutes": 104.49
      }
    ],
    "advice": "Sun is down. First sun window: 12:24 PM–2:08 PM.",
    "current": {
      "at": "2026-12-19T18:53:18.052Z",
      "state": "down",
      "altitudeDeg": -86.504,
      "azimuthDeg": 357.065,
      "nextTransitionAt": "2026-12-20T01:45:02.577Z",
      "nextTransitionTo": "shade",
      "message": "Sun is down. First sun window: 12:24 PM–2:08 PM."
    },
    "skyPathCount": 146,
    "skyPathMaxAltitudeDeg": 39.649,
    "skyPathAltitudeAtSolarNoonDeg": {
      "at": "2026-12-20T06:50:00.000Z",
      "altitudeDeg": 39.649,
      "azimuthDeg": 178.711,
      "state": "shade"
    }
  },
  "skyChart": {
    "rootTag": "svg",
    "svgCount": 1,
    "geometry": [
      {
        "width": 486,
        "height": 267,
        "shapeCount": 20,
        "pathsWithLength": 4,
        "totalPathLength": 287.1,
        "nonzeroBBoxShapes": 20
      }
    ],
    "svgText": "0° 30° 60° 90° N E S W N In front of this spot Opposite wall · 34°",
    "htmlText": "Sky path for East balcony on Sun, 20 Dec 2026Sky path for East balcony on Sun, 20 Dec 2026. The spot faces East 90 degrees. Azimuth runs along the bottom from north on the left, through east, south and west, back to north on the right. Altitude above the horizon runs up the left from 0 to 90 degrees. A pale band marks the half-space in front of the spot. A dark line marks the top of the opposite wall, which blocks the sun below 33.7° across that band. Sunrise is at 7:15 AM and sunset is at 5:33 PM local time. Solid amber line segments show direct sun; dashed slate portions are daylight blocked by the wall or outside the half-space in front. Direct sun windows: 10:39 AM – 12:24 PM. At the current time the sun is below the horizon.0°30°60°90°NESWNIn front of this spotOpposite wall · 34°",
    "summaryText": "Sky path for East balcony on Sun, 20 Dec 2026 Sky path for East balcony on Sun, 20 Dec 2026. The spot faces East 90 degrees. Azimuth runs along the bottom from north on the left, through east, south and west, back to north on the right. Altitude above the horizon runs up the left from 0 to 90 degrees. A pale band marks the half-space in front of the spot. A dark line marks the top of the opposite wall, which blocks the sun below 33.7° across that band. Sunrise is at 7:15 AM and sunset is at 5:33 PM local time. Solid amber line segments show direct sun; dashed slate portions are daylight blocked by the wall or outside the half-space in front. Direct sun windows: 10:39 AM – 12:24 PM. At the current time the sun is below the horizon.",
    "summaryChunks": [
      {
        "source": "chart-root:aria-labelledby#sky-r0-title",
        "text": "Sky path for East balcony on Sun, 20 Dec 2026"
      },
      {
        "source": "chart-root:aria-labelledby#sky-r0-desc",
        "text": "Sky path for East balcony on Sun, 20 Dec 2026. The spot faces East 90 degrees. Azimuth runs along the bottom from north on the left, through east, south and west, back to north on the right. Altitude above the horizon runs up the left from 0 to 90 degrees. A pale band marks the half-space in front of the spot. A dark line marks the top of the opposite wall, which blocks the sun below 33.7° across that band. Sunrise is at 7:15 AM and sunset is at 5:33 PM local time. Solid amber line segments show direct sun; dashed slate portions are daylight blocked by the wall or outside the half-space in front. Direct sun windows: 10:39 AM – 12:24 PM. At the current time the sun is below the horizon."
      }
    ],
    "cardinals": {
      "N": true,
      "E": true,
      "S": true,
      "W": true
    }
  },
  "skyChartShotElement": {
    "tag": "section",
    "testid": "sky-chart-card",
    "width": 528,
    "height": 441,
    "textSnippet": "SKY PATH Where the sun travels Facing East · 90° In front of this spot Direct sun Daylight, blocked "
  },
  "compare": {
    "a": {
      "label": "East balcony",
      "tag": "select",
      "value": "d1e3b64d-8f33-4bd1-819b-0b6dd4323778",
      "fields": {
        "compare-status": {
          "exists": true,
          "visible": true,
          "text": "Sun is down"
        },
        "compare-total": {
          "exists": true,
          "visible": true,
          "text": "1 h 45 min of direct sun"
        },
        "compare-longest": {
          "exists": true,
          "visible": true,
          "text": "10:39 AM – 12:24 PM · 1 h 45 min"
        },
        "compare-windows": {
          "exists": true,
          "visible": true,
          "text": "10:39 AM – 12:24 PM · 1 h 45 min"
        }
      },
      "bar": {
        "tag": "div",
        "role": null,
        "width": 425,
        "height": 10,
        "parentWidth": 427,
        "parentTag": "div",
        "parentDisplay": "block",
        "childCount": 0,
        "mode": "fill-in-parent",
        "fillWidth": 425,
        "trackWidth": 427,
        "fraction": 0.995,
        "inlineWidth": "100%",
        "ariaValueNow": null,
        "ariaValueMax": null,
        "background": "rgba(0, 0, 0, 0)",
        "exists": true,
        "visible": true
      }
    },
    "b": {
      "label": "West balcony",
      "tag": "select",
      "value": "ae5d4e7d-b9ea-4c27-ba2e-64f3e09ab247",
      "fields": {
        "compare-status": {
          "exists": true,
          "visible": true,
          "text": "Sun is down"
        },
        "compare-total": {
          "exists": true,
          "visible": true,
          "text": "1 h 45 min of direct sun"
        },
        "compare-longest": {
          "exists": true,
          "visible": true,
          "text": "12:24 PM – 2:08 PM · 1 h 45 min"
        },
        "compare-windows": {
          "exists": true,
          "visible": true,
          "text": "12:24 PM – 2:08 PM · 1 h 45 min"
        }
      },
      "bar": {
        "tag": "div",
        "role": null,
        "width": 425,
        "height": 10,
        "parentWidth": 427,
        "parentTag": "div",
        "parentDisplay": "block",
        "childCount": 0,
        "mode": "fill-in-parent",
        "fillWidth": 425,
        "trackWidth": 427,
        "fraction": 0.995,
        "inlineWidth": "99.99%",
        "ariaValueNow": null,
        "ariaValueMax": null,
        "background": "rgba(0, 0, 0, 0)",
        "exists": true,
        "visible": true
      }
    },
    "totalA": 105,
    "totalB": 105
  },
  "compareSwap": {
    "attempted": true,
    "after": {
      "select": "West balcony",
      "total": "1 h 45 min of direct sun",
      "status": "Sun is down",
      "windows": "12:24 PM – 2:08 PM · 1 h 45 min"
    },
    "matchesB": true,
    "changedFromEast": true,
    "restored": true
  },
  "westSelectResponseStatus": null,
  "winterWestUi": {
    "status": "Sun is down",
    "advice": "Sun is down. First sun window: 12:24 PM–2:08 PM.",
    "totalText": "1 h 45 min of direct sun",
    "totalMinutes": 105,
    "longestText": "Longest window 12:24 PM – 2:08 PM · 1 h 45 min",
    "longestMinutes": 105,
    "windowsText": "12:24 PM – 2:08 PM · 1 h 45 min",
    "windowsRows": {
      "count": 1,
      "mode": "semantic-rows",
      "sample": [
        "12:24 PM – 2:08 PM · 1 h 45 min"
      ]
    },
    "dateValue": "2026-12-20"
  },
  "winterCompare": {
    "eastTotalMinutes": 105,
    "westTotalMinutes": 105,
    "eastWindows": [
      {
        "start": "2026-12-20T05:09:49.687Z",
        "end": "2026-12-20T06:54:19.687Z",
        "durationMinutes": 104.5
      }
    ],
    "westWindows": [
      {
        "start": "2026-12-20T06:54:19.687Z",
        "end": "2026-12-20T08:38:48.984Z",
        "durationMinutes": 104.49
      }
    ],
    "eastAdvice": "Sun is down. First sun window: 10:39 AM–12:24 PM.",
    "westAdvice": "Sun is down. First sun window: 12:24 PM–2:08 PM.",
    "adviceChanged": true
  },
  "winterEastAfterReturn": {
    "status": "Sun is down",
    "advice": "Sun is down. First sun window: 10:39 AM–12:24 PM.",
    "totalText": "1 h 45 min of direct sun",
    "totalMinutes": 105,
    "longestText": "Longest window 10:39 AM – 12:24 PM · 1 h 45 min",
    "longestMinutes": 105,
    "windowsText": "10:39 AM – 12:24 PM · 1 h 45 min",
    "windowsRows": {
      "count": 1,
      "mode": "semantic-rows",
      "sample": [
        "10:39 AM – 12:24 PM · 1 h 45 min"
      ]
    },
    "dateValue": "2026-12-20"
  },
  "dateSetSummer": {
    "changed": true,
    "status": 200,
    "value": "2027-06-21",
    "from": "2026-12-20"
  },
  "summerEastUi": {
    "status": "Sun on this date",
    "advice": "Best window on Mon, 21 Jun: 8:17 AM–12:28 PM (4 h 11 min).",
    "totalText": "4 h 11 min of direct sun",
    "totalMinutes": 251,
    "longestText": "Longest window 8:17 AM – 12:28 PM · 4 h 11 min",
    "longestMinutes": 251,
    "windowsText": "8:17 AM – 12:28 PM · 4 h 11 min",
    "windowsRows": {
      "count": 1,
      "mode": "semantic-rows",
      "sample": [
        "8:17 AM – 12:28 PM · 4 h 11 min"
      ]
    },
    "dateValue": "2027-06-21"
  },
  "summerEastServer": {
    "date": "2027-06-21",
    "timezone": "Asia/Kolkata",
    "computedAt": "2026-12-19T18:53:53.006Z",
    "sunrise": "2027-06-21T00:07:40.312Z",
    "sunset": "2027-06-21T13:49:29.531Z",
    "solarNoon": "2027-06-21T06:58:34.741Z",
    "daylightMinutes": 821.82,
    "obstructionElevationDeg": 33.69,
    "totalSunMinutes": 251.02,
    "longestWindow": {
      "start": "2027-06-21T02:47:33.984Z",
      "end": "2027-06-21T06:58:34.921Z",
      "durationMinutes": 251.02
    },
    "intervals": [
      {
        "start": "2027-06-21T02:47:33.984Z",
        "end": "2027-06-21T06:58:34.921Z",
        "durationMinutes": 251.02
      }
    ],
    "advice": "Best window on Mon, 21 Jun: 8:17 AM–12:28 PM (4 h 11 min).",
    "current": null,
    "skyPathCount": 146,
    "skyPathMaxAltitudeDeg": 86.51,
    "skyPathAltitudeAtSolarNoonDeg": {
      "at": "2027-06-21T07:00:00.000Z",
      "altitudeDeg": 86.51,
      "azimuthDeg": 185.361,
      "state": "shade"
    }
  },
  "summerEastAdviceChanged": true,
  "noonAltitude": {
    "winter": 39.649,
    "summer": 86.51
  },
  "dateContext": {
    "inputValue": "2027-06-21",
    "bodyMentions2027": true,
    "bodyMentions21Jun": true
  },
  "summerWestUi": {
    "status": "Sun on this date",
    "advice": "Best window on Mon, 21 Jun: 12:28 PM–4:39 PM (4 h 11 min).",
    "totalText": "4 h 11 min of direct sun",
    "totalMinutes": 251,
    "longestText": "Longest window 12:28 PM – 4:39 PM · 4 h 11 min",
    "longestMinutes": 251,
    "windowsText": "12:28 PM – 4:39 PM · 4 h 11 min",
    "windowsRows": {
      "count": 1,
      "mode": "semantic-rows",
      "sample": [
        "12:28 PM – 4:39 PM · 4 h 11 min"
      ]
    },
    "dateValue": "2027-06-21"
  },
  "summerWestServer": {
    "date": "2027-06-21",
    "timezone": "Asia/Kolkata",
    "computedAt": "2026-12-19T18:54:07.151Z",
    "sunrise": "2027-06-21T00:07:40.312Z",
    "sunset": "2027-06-21T13:49:29.531Z",
    "solarNoon": "2027-06-21T06:58:34.741Z",
    "daylightMinutes": 821.82,
    "obstructionElevationDeg": 33.69,
    "totalSunMinutes": 251.02,
    "longestWindow": {
      "start": "2027-06-21T06:58:34.921Z",
      "end": "2027-06-21T11:09:35.859Z",
      "durationMinutes": 251.02
    },
    "intervals": [
      {
        "start": "2027-06-21T06:58:34.921Z",
        "end": "2027-06-21T11:09:35.859Z",
        "durationMinutes": 251.02
      }
    ],
    "advice": "Best window on Mon, 21 Jun: 12:28 PM–4:39 PM (4 h 11 min).",
    "current": null,
    "skyPathCount": 146,
    "skyPathMaxAltitudeDeg": 86.51,
    "skyPathAltitudeAtSolarNoonDeg": {
      "at": "2027-06-21T07:00:00.000Z",
      "altitudeDeg": 86.51,
      "azimuthDeg": 185.361,
      "state": "sun"
    }
  },
  "dateSetBackToWinter": {
    "changed": true,
    "status": 200,
    "value": "2026-12-20",
    "from": "2027-06-21"
  },
  "winterEastAfterRoundTrip": {
    "status": "Sun is down",
    "advice": "Sun is down. First sun window: 10:39 AM–12:24 PM.",
    "totalText": "1 h 45 min of direct sun",
    "totalMinutes": 105,
    "longestText": "Longest window 10:39 AM – 12:24 PM · 1 h 45 min",
    "longestMinutes": 105,
    "windowsText": "10:39 AM – 12:24 PM · 1 h 45 min",
    "windowsRows": {
      "count": 1,
      "mode": "semantic-rows",
      "sample": [
        "10:39 AM – 12:24 PM · 1 h 45 min"
      ]
    },
    "dateValue": "2026-12-20"
  },
  "addEditorTitle": "Add a spot",
  "addCityControl": {
    "tag": "select",
    "shown": "Jaipur",
    "options": [
      {
        "value": "Jaipur",
        "text": "Jaipur"
      },
      {
        "value": "Delhi",
        "text": "Delhi"
      },
      {
        "value": "Mumbai",
        "text": "Mumbai"
      },
      {
        "value": "Bengaluru",
        "text": "Bengaluru"
      },
      {
        "value": "Srinagar",
        "text": "Srinagar"
      },
      {
        "value": "Leh",
        "text": "Leh"
      },
      {
        "value": "custom",
        "text": "Custom location"
      }
    ]
  },
  "addCompass": {
    "tag": "div",
    "svgChildren": 13,
    "text": "N N 0° E 90° S 180° W 270°",
    "width": 550,
    "height": 64
  },
  "addPreviewPending": {
    "observed": true,
    "signal": "preview-aria-busy"
  },
  "addToast": "Added “North test”.",
  "northTest": {
    "spotId": "1461740a-5dd2-49f9-8ded-590af1edaddd",
    "previewOpening": "Preview for Sun, 20 Dec 2026: 3 h 29 min of direct sun. LIVE PREVIEW Sun, 20 Dec 2026 · IST LIVE 3 h 29 min of direct sun 10:39 AM – 2:08 PM · 3 h 29 min OPPOSITE WALL 33.7° above horizon LONGEST WINDOW 3 h 29 min WINDOWS 1 window Preview only — your draft isn’t saved yet. Uses the date selected in the header.",
    "previewFinal": "Preview for Sun, 20 Dec 2026: 0 min of direct sun. LIVE PREVIEW Sun, 20 Dec 2026 · IST LIVE 0 min of direct sun No direct sun on this date. OPPOSITE WALL 26.6° above horizon LONGEST WINDOW No sun window WINDOWS 0 windows Preview only — your draft isn’t saved yet. Uses the date selected in the header.",
    "pendingObserved": {
      "observed": true,
      "signal": "preview-aria-busy"
    },
    "savedSpot": {
      "facingAzimuthDeg": 0,
      "obstructionDistanceM": 10,
      "obstructionHeightM": 5,
      "latitude": 26.9124,
      "longitude": 75.7873,
      "timezone": "Asia/Kolkata",
      "cityLabel": "Jaipur"
    },
    "ui": {
      "status": "Sun is down",
      "advice": "No direct sun reaches this spot on Sun, 20 Dec. Try a south- or west-facing spot or lower the obstruction.",
      "totalText": "0 min of direct sun",
      "totalMinutes": 0,
      "longestText": "No sun window",
      "windowsText": "No direct sun windows on this date. The sun stays below the horizon, or this spot’s facing and the wall opposite keep direct sun off it all day. The dashed parts of the sky path show that daylight.",
      "windowsRows": {
        "count": 0,
        "mode": "empty-state",
        "sample": [],
        "emptyText": "No direct sun windows on this date. The sun stays below the horizon, or this spot’s facing and the wall opposite keep direct sun off it all day. The dashed part"
      },
      "dateValue": "2026-12-20"
    },
    "server": {
      "date": "2026-12-20",
      "timezone": "Asia/Kolkata",
      "computedAt": "2026-12-19T18:54:35.551Z",
      "sunrise": "2026-12-20T01:45:02.577Z",
      "sunset": "2026-12-20T12:03:36.327Z",
      "solarNoon": "2026-12-20T06:54:19.232Z",
      "daylightMinutes": 618.56,
      "obstructionElevationDeg": 26.565,
      "totalSunMinutes": 0,
      "longestWindow": null,
      "intervals": [],
      "advice": "No direct sun reaches this spot on Sun, 20 Dec. Try a south- or west-facing spot or lower the obstruction.",
      "current": {
        "at": "2026-12-19T18:54:35.551Z",
        "state": "down",
        "altitudeDeg": -86.507,
        "azimuthDeg": 1.926,
        "nextTransitionAt": "2026-12-20T01:45:02.577Z",
        "nextTransitionTo": "shade",
        "message": "No direct sun reaches this spot on Sun, 20 Dec. Try a south- or west-facing spot or lower the obstruction."
      },
      "skyPathCount": 146,
      "skyPathMaxAltitudeDeg": 39.649,
      "skyPathAltitudeAtSolarNoonDeg": {
        "at": "2026-12-20T06:50:00.000Z",
        "altitudeDeg": 39.649,
        "azimuthDeg": 178.711,
        "state": "shade"
      }
    }
  },
  "deleteConfirmText": "Delete “North test”? This removes the spot from the shared workspace for everyone using it. It can’t be undone. Cancel Delete spot",
  "deleteToast": "Deleted “North test”.",
  "deleteNorth": {
    "deleted": true,
    "countAfterReload": 0,
    "finalNames": [
      "East balcony",
      "West balcony"
    ]
  },
  "editPreviewPending": {
    "observed": true,
    "signal": "preview-aria-busy"
  },
  "editToast": "Saved “East balcony”.",
  "eastAfterSaveSig": {
    "postChartSig": {
      "testid": "sky-chart",
      "htmlLength": 5174,
      "htmlHash": "933445d5",
      "shapeCount": 17,
      "pathLength": 247.5,
      "bars": [],
      "textLength": 0
    },
    "postTimelineSig": {
      "testid": "day-timeline",
      "htmlLength": 3251,
      "htmlHash": "e9724f05",
      "shapeCount": 16,
      "pathLength": 22.4,
      "bars": [],
      "textLength": 0
    }
  },
  "editDateAfterReload": "2026-12-20",
  "eastEdit": {
    "baseline": {
      "totalText": "1 h 45 min of direct sun",
      "totalMinutes": 105,
      "longestText": "Longest window 10:39 AM – 12:24 PM · 1 h 45 min",
      "windowsText": "10:39 AM – 12:24 PM · 1 h 45 min",
      "windowsRows": {
        "count": 1,
        "mode": "semantic-rows",
        "sample": [
          "10:39 AM – 12:24 PM · 1 h 45 min"
        ]
      },
      "server": {
        "date": "2026-12-20",
        "timezone": "Asia/Kolkata",
        "computedAt": "2026-12-19T18:54:43.337Z",
        "sunrise": "2026-12-20T01:45:02.577Z",
        "sunset": "2026-12-20T12:03:36.327Z",
        "solarNoon": "2026-12-20T06:54:19.232Z",
        "daylightMinutes": 618.56,
        "obstructionElevationDeg": 33.69,
        "totalSunMinutes": 104.5,
        "longestWindow": {
          "start": "2026-12-20T05:09:49.687Z",
          "end": "2026-12-20T06:54:19.687Z",
          "durationMinutes": 104.5
        },
        "intervals": [
          {
            "start": "2026-12-20T05:09:49.687Z",
            "end": "2026-12-20T06:54:19.687Z",
            "durationMinutes": 104.5
          }
        ],
        "advice": "Sun is down. First sun window: 10:39 AM–12:24 PM.",
        "current": {
          "at": "2026-12-19T18:54:43.337Z",
          "state": "down",
          "altitudeDeg": -86.505,
          "azimuthDeg": 2.414,
          "nextTransitionAt": "2026-12-20T01:45:02.577Z",
          "nextTransitionTo": "shade",
          "message": "Sun is down. First sun window: 10:39 AM–12:24 PM."
        },
        "skyPathCount": 146,
        "skyPathMaxAltitudeDeg": 39.649,
        "skyPathAltitudeAtSolarNoonDeg": {
          "at": "2026-12-20T06:50:00.000Z",
          "altitudeDeg": 39.649,
          "azimuthDeg": 178.711,
          "state": "sun"
        }
      }
    },
    "previewBefore": "Preview for Sun, 20 Dec 2026: 1 h 45 min of direct sun. LIVE PREVIEW Sun, 20 Dec 2026 · IST LIVE 1 h 45 min of direct sun 10:39 AM – 12:24 PM · 1 h 45 min OPPOSITE WALL 33.7° above horizon LONGEST WINDOW 1 h 45 min WINDOWS 1 window Preview only — your draft isn’t saved yet. Uses the date selected in the header.",
    "previewAfter": "Preview for Sun, 20 Dec 2026: 0 min of direct sun. LIVE PREVIEW Sun, 20 Dec 2026 · IST LIVE 0 min of direct sun No direct sun on this date. OPPOSITE WALL 65.8° above horizon LONGEST WINDOW No sun window WINDOWS 0 windows Preview only — your draft isn’t saved yet. Uses the date selected in the header.",
    "previewMinutesBefore": 105,
    "previewMinutesAfter": 0,
    "pendingObserved": {
      "observed": true,
      "signal": "preview-aria-busy"
    },
    "postEdit": {
      "status": "Sun is down",
      "advice": "No direct sun reaches this spot on Sun, 20 Dec. Try a south- or west-facing spot or lower the obstruction.",
      "totalText": "0 min of direct sun",
      "totalMinutes": 0,
      "longestText": "No sun window",
      "windowsText": "No direct sun windows on this date. The sun stays below the horizon, or this spot’s facing and the wall opposite keep direct sun off it all day. The dashed parts of the sky path show that daylight.",
      "windowsRows": {
        "count": 0,
        "mode": "empty-state",
        "sample": [],
        "emptyText": "No direct sun windows on this date. The sun stays below the horizon, or this spot’s facing and the wall opposite keep direct sun off it all day. The dashed part"
      },
      "dateValue": "2026-12-20"
    },
    "postReload": {
      "status": "Sun is down",
      "advice": "No direct sun reaches this spot on Sun, 20 Dec. Try a south- or west-facing spot or lower the obstruction.",
      "totalText": "0 min of direct sun",
      "totalMinutes": 0,
      "windowsText": "No direct sun windows on this date. The sun stays below the horizon, or this spot’s facing and the wall opposite keep direct sun off it all day. The dashed parts of the sky path show that daylight.",
      "windowsRows": {
        "count": 0,
        "mode": "empty-state",
        "sample": [],
        "emptyText": "No direct sun windows on this date. The sun stays below the horizon, or this spot’s facing and the wall opposite keep direct sun off it all day. The dashed part"
      },
      "dateAfterReload": "2026-12-20"
    },
    "restored": {
      "status": "Sun is down",
      "advice": "Sun is down. First sun window: 10:39 AM–12:24 PM.",
      "totalText": "1 h 45 min of direct sun",
      "totalMinutes": 105,
      "windowsText": "10:39 AM – 12:24 PM · 1 h 45 min",
      "windowsRows": {
        "count": 1,
        "mode": "semantic-rows",
        "sample": [
          "10:39 AM – 12:24 PM · 1 h 45 min"
        ]
      }
    },
    "savedGeometry": {
      "facingAzimuthDeg": 90,
      "obstructionDistanceM": 18,
      "obstructionHeightM": 40
    },
    "editedSpot": {
      "apiPostEdit": {
        "date": "2026-12-20",
        "timezone": "Asia/Kolkata",
        "computedAt": "2026-12-19T18:54:47.743Z",
        "sunrise": "2026-12-20T01:45:02.577Z",
        "sunset": "2026-12-20T12:03:36.327Z",
        "solarNoon": "2026-12-20T06:54:19.232Z",
        "daylightMinutes": 618.56,
        "obstructionElevationDeg": 65.772,
        "totalSunMinutes": 0,
        "longestWindow": null,
        "intervals": [],
        "advice": "No direct sun reaches this spot on Sun, 20 Dec. Try a south- or west-facing spot or lower the obstruction.",
        "current": {
          "at": "2026-12-19T18:54:47.743Z",
          "state": "down",
          "altitudeDeg": -86.505,
          "azimuthDeg": 2.69,
          "nextTransitionAt": "2026-12-20T01:45:02.577Z",
          "nextTransitionTo": "shade",
          "message": "No direct sun reaches this spot on Sun, 20 Dec. Try a south- or west-facing spot or lower the obstruction."
        },
        "skyPathCount": 146,
        "skyPathMaxAltitudeDeg": 39.649,
        "skyPathAltitudeAtSolarNoonDeg": {
          "at": "2026-12-20T06:50:00.000Z",
          "altitudeDeg": 39.649,
          "azimuthDeg": 178.711,
          "state": "shade"
        }
      },
      "apiPostReload": {
        "date": "2026-12-20",
        "timezone": "Asia/Kolkata",
        "computedAt": "2026-12-19T18:54:53.021Z",
        "sunrise": "2026-12-20T01:45:02.577Z",
        "sunset": "2026-12-20T12:03:36.327Z",
        "solarNoon": "2026-12-20T06:54:19.232Z",
        "daylightMinutes": 618.56,
        "obstructionElevationDeg": 65.772,
        "totalSunMinutes": 0,
        "longestWindow": null,
        "intervals": [],
        "advice": "No direct sun reaches this spot on Sun, 20 Dec. Try a south- or west-facing spot or lower the obstruction.",
        "current": {
          "at": "2026-12-19T18:54:53.021Z",
          "state": "down",
          "altitudeDeg": -86.504,
          "azimuthDeg": 3.02,
          "nextTransitionAt": "2026-12-20T01:45:02.577Z",
          "nextTransitionTo": "shade",
          "message": "No direct sun reaches this spot on Sun, 20 Dec. Try a south- or west-facing spot or lower the obstruction."
        },
        "skyPathCount": 146,
        "skyPathMaxAltitudeDeg": 39.649,
        "skyPathAltitudeAtSolarNoonDeg": {
          "at": "2026-12-20T06:50:00.000Z",
          "altitudeDeg": 39.649,
          "azimuthDeg": 178.711,
          "state": "shade"
        }
      },
      "apiRestored": {
        "date": "2026-12-20",
        "timezone": "Asia/Kolkata",
        "computedAt": "2026-12-19T18:54:57.749Z",
        "sunrise": "2026-12-20T01:45:02.577Z",
        "sunset": "2026-12-20T12:03:36.327Z",
        "solarNoon": "2026-12-20T06:54:19.232Z",
        "daylightMinutes": 618.56,
        "obstructionElevationDeg": 33.69,
        "totalSunMinutes": 104.5,
        "longestWindow": {
          "start": "2026-12-20T05:09:49.687Z",
          "end": "2026-12-20T06:54:19.687Z",
          "durationMinutes": 104.5
        },
        "intervals": [
          {
            "start": "2026-12-20T05:09:49.687Z",
            "end": "2026-12-20T06:54:19.687Z",
            "durationMinutes": 104.5
          }
        ],
        "advice": "Sun is down. First sun window: 10:39 AM–12:24 PM.",
        "current": {
          "at": "2026-12-19T18:54:57.749Z",
          "state": "down",
          "altitudeDeg": -86.503,
          "azimuthDeg": 3.316,
          "nextTransitionAt": "2026-12-20T01:45:02.577Z",
          "nextTransitionTo": "shade",
          "message": "Sun is down. First sun window: 10:39 AM–12:24 PM."
        },
        "skyPathCount": 146,
        "skyPathMaxAltitudeDeg": 39.649,
        "skyPathAltitudeAtSolarNoonDeg": {
          "at": "2026-12-20T06:50:00.000Z",
          "altitudeDeg": 39.649,
          "azimuthDeg": 178.711,
          "state": "sun"
        }
      }
    },
    "chartChanged": true,
    "timelineChanged": true
  }
}
```

## Server snapshots via API (JSON)

```json
{
  "spotsBefore": [
    {
      "spotId": "d1e3b64d-8f33-4bd1-819b-0b6dd4323778",
      "name": "East balcony",
      "cityLabel": "Jaipur",
      "latitude": 26.9124,
      "longitude": 75.7873,
      "timezone": "Asia/Kolkata",
      "facingAzimuthDeg": 90,
      "obstructionDistanceM": 18,
      "obstructionHeightM": 12,
      "createdAt": "2026-12-19T18:08:09.874Z",
      "updatedAt": "2026-12-19T18:49:25.129Z"
    },
    {
      "spotId": "ae5d4e7d-b9ea-4c27-ba2e-64f3e09ab247",
      "name": "West balcony",
      "cityLabel": "Jaipur",
      "latitude": 26.9124,
      "longitude": 75.7873,
      "timezone": "Asia/Kolkata",
      "facingAzimuthDeg": 270,
      "obstructionDistanceM": 18,
      "obstructionHeightM": 12,
      "createdAt": "2026-12-19T18:08:10.058Z",
      "updatedAt": "2026-12-19T18:08:10.058Z"
    }
  ],
  "rawFetches": 9,
  "eastWinter": {
    "spotId": "d1e3b64d-8f33-4bd1-819b-0b6dd4323778",
    "date": "2026-12-20",
    "timezone": "Asia/Kolkata",
    "computedAt": "2026-12-19T18:53:17.948Z",
    "sunrise": "2026-12-20T01:45:02.577Z",
    "sunset": "2026-12-20T12:03:36.327Z",
    "solarNoon": "2026-12-20T06:54:19.232Z",
    "daylightMinutes": 618.56,
    "obstructionElevationDeg": 33.69,
    "totalSunMinutes": 104.5,
    "longestWindow": {
      "start": "2026-12-20T05:09:49.687Z",
      "end": "2026-12-20T06:54:19.687Z",
      "durationMinutes": 104.5
    },
    "intervals": [
      {
        "start": "2026-12-20T05:09:49.687Z",
        "end": "2026-12-20T06:54:19.687Z",
        "durationMinutes": 104.5
      }
    ],
    "advice": "Sun is down. First sun window: 10:39 AM–12:24 PM.",
    "current": {
      "at": "2026-12-19T18:53:17.948Z",
      "state": "down",
      "altitudeDeg": -86.504,
      "azimuthDeg": 357.059,
      "nextTransitionAt": "2026-12-20T01:45:02.577Z",
      "nextTransitionTo": "shade",
      "message": "Sun is down. First sun window: 10:39 AM–12:24 PM."
    },
    "skyPathCount": 146,
    "skyPathMaxAltitudeDeg": 39.649,
    "skyPathAltitudeAtSolarNoonDeg": {
      "at": "2026-12-20T06:50:00.000Z",
      "altitudeDeg": 39.649,
      "azimuthDeg": 178.711,
      "state": "sun"
    }
  },
  "westWinter": {
    "spotId": "ae5d4e7d-b9ea-4c27-ba2e-64f3e09ab247",
    "date": "2026-12-20",
    "timezone": "Asia/Kolkata",
    "computedAt": "2026-12-19T18:53:18.052Z",
    "sunrise": "2026-12-20T01:45:02.577Z",
    "sunset": "2026-12-20T12:03:36.327Z",
    "solarNoon": "2026-12-20T06:54:19.232Z",
    "daylightMinutes": 618.56,
    "obstructionElevationDeg": 33.69,
    "totalSunMinutes": 104.49,
    "longestWindow": {
      "start": "2026-12-20T06:54:19.687Z",
      "end": "2026-12-20T08:38:48.984Z",
      "durationMinutes": 104.49
    },
    "intervals": [
      {
        "start": "2026-12-20T06:54:19.687Z",
        "end": "2026-12-20T08:38:48.984Z",
        "durationMinutes": 104.49
      }
    ],
    "advice": "Sun is down. First sun window: 12:24 PM–2:08 PM.",
    "current": {
      "at": "2026-12-19T18:53:18.052Z",
      "state": "down",
      "altitudeDeg": -86.504,
      "azimuthDeg": 357.065,
      "nextTransitionAt": "2026-12-20T01:45:02.577Z",
      "nextTransitionTo": "shade",
      "message": "Sun is down. First sun window: 12:24 PM–2:08 PM."
    },
    "skyPathCount": 146,
    "skyPathMaxAltitudeDeg": 39.649,
    "skyPathAltitudeAtSolarNoonDeg": {
      "at": "2026-12-20T06:50:00.000Z",
      "altitudeDeg": 39.649,
      "azimuthDeg": 178.711,
      "state": "shade"
    }
  },
  "eastSummer": {
    "spotId": "d1e3b64d-8f33-4bd1-819b-0b6dd4323778",
    "date": "2027-06-21",
    "timezone": "Asia/Kolkata",
    "computedAt": "2026-12-19T18:53:53.006Z",
    "sunrise": "2027-06-21T00:07:40.312Z",
    "sunset": "2027-06-21T13:49:29.531Z",
    "solarNoon": "2027-06-21T06:58:34.741Z",
    "daylightMinutes": 821.82,
    "obstructionElevationDeg": 33.69,
    "totalSunMinutes": 251.02,
    "longestWindow": {
      "start": "2027-06-21T02:47:33.984Z",
      "end": "2027-06-21T06:58:34.921Z",
      "durationMinutes": 251.02
    },
    "intervals": [
      {
        "start": "2027-06-21T02:47:33.984Z",
        "end": "2027-06-21T06:58:34.921Z",
        "durationMinutes": 251.02
      }
    ],
    "advice": "Best window on Mon, 21 Jun: 8:17 AM–12:28 PM (4 h 11 min).",
    "current": null,
    "skyPathCount": 146,
    "skyPathMaxAltitudeDeg": 86.51,
    "skyPathAltitudeAtSolarNoonDeg": {
      "at": "2027-06-21T07:00:00.000Z",
      "altitudeDeg": 86.51,
      "azimuthDeg": 185.361,
      "state": "shade"
    }
  },
  "westSummer": {
    "spotId": "ae5d4e7d-b9ea-4c27-ba2e-64f3e09ab247",
    "date": "2027-06-21",
    "timezone": "Asia/Kolkata",
    "computedAt": "2026-12-19T18:54:07.151Z",
    "sunrise": "2027-06-21T00:07:40.312Z",
    "sunset": "2027-06-21T13:49:29.531Z",
    "solarNoon": "2027-06-21T06:58:34.741Z",
    "daylightMinutes": 821.82,
    "obstructionElevationDeg": 33.69,
    "totalSunMinutes": 251.02,
    "longestWindow": {
      "start": "2027-06-21T06:58:34.921Z",
      "end": "2027-06-21T11:09:35.859Z",
      "durationMinutes": 251.02
    },
    "intervals": [
      {
        "start": "2027-06-21T06:58:34.921Z",
        "end": "2027-06-21T11:09:35.859Z",
        "durationMinutes": 251.02
      }
    ],
    "advice": "Best window on Mon, 21 Jun: 12:28 PM–4:39 PM (4 h 11 min).",
    "current": null,
    "skyPathCount": 146,
    "skyPathMaxAltitudeDeg": 86.51,
    "skyPathAltitudeAtSolarNoonDeg": {
      "at": "2027-06-21T07:00:00.000Z",
      "altitudeDeg": 86.51,
      "azimuthDeg": 185.361,
      "state": "sun"
    }
  },
  "northTest": {
    "spotId": "1461740a-5dd2-49f9-8ded-590af1edaddd",
    "date": "2026-12-20",
    "timezone": "Asia/Kolkata",
    "computedAt": "2026-12-19T18:54:35.551Z",
    "sunrise": "2026-12-20T01:45:02.577Z",
    "sunset": "2026-12-20T12:03:36.327Z",
    "solarNoon": "2026-12-20T06:54:19.232Z",
    "daylightMinutes": 618.56,
    "obstructionElevationDeg": 26.565,
    "totalSunMinutes": 0,
    "longestWindow": null,
    "intervals": [],
    "advice": "No direct sun reaches this spot on Sun, 20 Dec. Try a south- or west-facing spot or lower the obstruction.",
    "current": {
      "at": "2026-12-19T18:54:35.551Z",
      "state": "down",
      "altitudeDeg": -86.507,
      "azimuthDeg": 1.926,
      "nextTransitionAt": "2026-12-20T01:45:02.577Z",
      "nextTransitionTo": "shade",
      "message": "No direct sun reaches this spot on Sun, 20 Dec. Try a south- or west-facing spot or lower the obstruction."
    },
    "skyPathCount": 146,
    "skyPathMaxAltitudeDeg": 39.649,
    "skyPathAltitudeAtSolarNoonDeg": {
      "at": "2026-12-20T06:50:00.000Z",
      "altitudeDeg": 39.649,
      "azimuthDeg": 178.711,
      "state": "shade"
    }
  }
}
```

## Accessibility checks (JSON)

```json
{
  "contrast": [
    {
      "id": "status-heading",
      "note": "[data-testid=\"status-heading\"]",
      "text": "Sun is down",
      "tag": "h2",
      "fontSize": 40,
      "fontWeight": 600,
      "largeText": true,
      "fg": "rgb(244, 239, 229)",
      "opacity": 1,
      "fgEffective": "rgb(244, 239, 229)",
      "bg": "rgb(38, 53, 64)",
      "bgSource": "status-band",
      "hasBgImage": true,
      "bgCandidates": 3,
      "ratio": 11,
      "threshold": 3,
      "meetsAA": true
    },
    {
      "id": "advice-text",
      "note": "[data-testid=\"advice-text\"]",
      "text": "Sun is down. First sun window: 10:39 AM–12:24 PM.",
      "tag": "p",
      "fontSize": 14.5,
      "fontWeight": 400,
      "largeText": false,
      "fg": "rgb(244, 239, 229)",
      "opacity": 0.9,
      "fgEffective": "rgb(223, 220, 213)",
      "bg": "rgb(38, 53, 64)",
      "bgSource": "status-band",
      "hasBgImage": true,
      "bgCandidates": 3,
      "ratio": 9.24,
      "threshold": 4.5,
      "meetsAA": true
    },
    {
      "id": "total-sun",
      "note": "[data-testid=\"total-sun\"]",
      "text": "1 h 45 min of direct sun",
      "tag": "span",
      "fontSize": 12,
      "fontWeight": 600,
      "largeText": false,
      "fg": "rgb(244, 239, 229)",
      "opacity": 1,
      "fgEffective": "rgb(244, 239, 229)",
      "bg": "rgb(71, 79, 78)",
      "bgSource": "span",
      "hasBgImage": true,
      "bgCandidates": 3,
      "ratio": 7.36,
      "threshold": 4.5,
      "meetsAA": true
    },
    {
      "id": "add-spot-button",
      "note": "[data-testid=\"add-spot\"]",
      "text": "Add spot",
      "tag": "button",
      "fontSize": 13.5,
      "fontWeight": 600,
      "largeText": false,
      "fg": "rgb(31, 41, 51)",
      "opacity": 1,
      "fgEffective": "rgb(31, 41, 51)",
      "bg": "rgb(246, 213, 154)",
      "bgSource": "add-spot",
      "hasBgImage": false,
      "bgCandidates": 1,
      "ratio": 10.47,
      "threshold": 4.5,
      "meetsAA": true
    },
    {
      "id": "today-button",
      "note": "[data-testid=\"today-button\"]",
      "text": "Today",
      "tag": "button",
      "fontSize": 12.5,
      "fontWeight": 600,
      "largeText": false,
      "fg": "rgb(31, 41, 51)",
      "opacity": 1,
      "fgEffective": "rgb(31, 41, 51)",
      "bg": "rgb(248, 233, 204)",
      "bgSource": "today-button",
      "hasBgImage": false,
      "bgCandidates": 1,
      "ratio": 12.31,
      "threshold": 4.5,
      "meetsAA": true
    },
    {
      "id": "date-input",
      "note": "[data-testid=\"date-input\"]",
      "text": "",
      "tag": "input",
      "fontSize": 13,
      "fontWeight": 600,
      "largeText": false,
      "fg": "rgb(31, 41, 51)",
      "opacity": 1,
      "fgEffective": "rgb(31, 41, 51)",
      "bg": "rgb(251, 248, 241)",
      "bgSource": "date-input",
      "hasBgImage": false,
      "bgCandidates": 1,
      "ratio": 13.91,
      "threshold": 4.5,
      "meetsAA": true
    },
    {
      "id": "muted-tagline",
      "note": "header tagline (muted text)",
      "text": "When winter sun finds your spot",
      "tag": "p",
      "fontSize": 13.5,
      "fontWeight": 400,
      "largeText": false,
      "fg": "rgb(85, 97, 106)",
      "opacity": 1,
      "fgEffective": "rgb(85, 97, 106)",
      "bg": "rgb(243, 239, 229)",
      "bgSource": "header",
      "hasBgImage": true,
      "bgCandidates": 2,
      "ratio": 5.52,
      "threshold": 4.5,
      "meetsAA": true
    },
    {
      "id": "chip-1",
      "note": "rounded chip/badge",
      "text": "Today",
      "tag": "button",
      "fontSize": 12.5,
      "fontWeight": 600,
      "largeText": false,
      "fg": "rgb(31, 41, 51)",
      "opacity": 1,
      "fgEffective": "rgb(31, 41, 51)",
      "bg": "rgb(248, 233, 204)",
      "bgSource": "today-button",
      "hasBgImage": false,
      "bgCandidates": 1,
      "ratio": 12.31,
      "threshold": 4.5,
      "meetsAA": true
    },
    {
      "id": "chip-2",
      "note": "rounded chip/badge",
      "text": "Clear-sky estimate",
      "tag": "span",
      "fontSize": 11,
      "fontWeight": 600,
      "largeText": false,
      "fg": "rgb(85, 97, 106)",
      "opacity": 1,
      "fgEffective": "rgb(85, 97, 106)",
      "bg": "rgb(248, 244, 235)",
      "bgSource": "span",
      "hasBgImage": true,
      "bgCandidates": 1,
      "ratio": 5.78,
      "threshold": 4.5,
      "meetsAA": true
    },
    {
      "id": "chip-3",
      "note": "rounded chip/badge",
      "text": "East · 90°",
      "tag": "span",
      "fontSize": 11,
      "fontWeight": 600,
      "largeText": false,
      "fg": "rgb(53, 66, 76)",
      "opacity": 1,
      "fgEffective": "rgb(53, 66, 76)",
      "bg": "rgb(254, 249, 239)",
      "bgSource": "span",
      "hasBgImage": true,
      "bgCandidates": 2,
      "ratio": 9.82,
      "threshold": 4.5,
      "meetsAA": true
    },
    {
      "id": "chip-4",
      "note": "rounded chip/badge",
      "text": "Wall 34°",
      "tag": "span",
      "fontSize": 11,
      "fontWeight": 600,
      "largeText": false,
      "fg": "rgb(53, 66, 76)",
      "opacity": 1,
      "fgEffective": "rgb(53, 66, 76)",
      "bg": "rgb(254, 249, 239)",
      "bgSource": "span",
      "hasBgImage": true,
      "bgCandidates": 2,
      "ratio": 9.82,
      "threshold": 4.5,
      "meetsAA": true
    },
    {
      "id": "chip-5",
      "note": "rounded chip/badge",
      "text": "West · 270°",
      "tag": "span",
      "fontSize": 11,
      "fontWeight": 600,
      "largeText": false,
      "fg": "rgb(53, 66, 76)",
      "opacity": 1,
      "fgEffective": "rgb(53, 66, 76)",
      "bg": "rgb(254, 251, 246)",
      "bgSource": "span",
      "hasBgImage": false,
      "bgCandidates": 1,
      "ratio": 10.01,
      "threshold": 4.5,
      "meetsAA": true
    },
    {
      "id": "chip-6",
      "note": "rounded chip/badge",
      "text": "1 h 45 min of direct sun",
      "tag": "span",
      "fontSize": 12,
      "fontWeight": 600,
      "largeText": false,
      "fg": "rgb(244, 239, 229)",
      "opacity": 1,
      "fgEffective": "rgb(244, 239, 229)",
      "bg": "rgb(71, 79, 78)",
      "bgSource": "span",
      "hasBgImage": true,
      "bgCandidates": 3,
      "ratio": 7.36,
      "threshold": 4.5,
      "meetsAA": true
    }
  ],
  "pageAudit": {
    "controlsCount": 9,
    "unnamedControls": [],
    "headings": [
      {
        "tag": "h1",
        "text": "dhoop."
      },
      {
        "tag": "h2",
        "text": "Your spots"
      },
      {
        "tag": "h2",
        "text": "Sun is down"
      },
      {
        "tag": "h3",
        "text": "Where the sun travels"
      },
      {
        "tag": "h3",
        "text": "Sun windows"
      },
      {
        "tag": "h2",
        "text": "Compare two spots"
      },
      {
        "tag": "h3",
        "text": "East balcony"
      },
      {
        "tag": "h4",
        "text": "ALL SUN WINDOWS 1"
      },
      {
        "tag": "h3",
        "text": "West balcony"
      },
      {
        "tag": "h4",
        "text": "ALL SUN WINDOWS 1"
      },
      {
        "tag": "h3",
        "text": ""
      },
      {
        "tag": "h3",
        "text": ""
      },
      {
        "tag": "h3",
        "text": ""
      },
      {
        "tag": "h3",
        "text": ""
      },
      {
        "tag": "h3",
        "text": ""
      }
    ],
    "landmarks": {
      "header": true,
      "main": true,
      "nav": true,
      "footer": true
    },
    "mainCount": 1,
    "imgsWithoutAlt": 0,
    "htmlLang": "en",
    "title": "Dhoop — When winter sun finds your spot",
    "svgsWithoutName": 0
  },
  "tabTraversal": {
    "stops": 9,
    "seenKeys": {
      "app-shell": 0,
      "date-prev": 1,
      "date-input": 2,
      "date-next": 6,
      "today-button": 7,
      "add-spot": 8
    },
    "requiredStops": {
      "date-input": {
        "key": "date-input",
        "own": "date-input",
        "closest": "date-input",
        "tag": "input",
        "type": "date",
        "name": "Date to calculate: Sunday, 20 December 2026",
        "outline": "solid 2px rgb(31, 41, 51)",
        "boxShadow": "none",
        "parentOutlineVisible": false,
        "focusVisible": true
      },
      "date-next": {
        "key": "date-next",
        "own": "date-next",
        "closest": "date-next",
        "tag": "button",
        "type": "button",
        "name": "Next day",
        "outline": "solid 2px rgb(31, 41, 51)",
        "boxShadow": "none",
        "parentOutlineVisible": false,
        "focusVisible": true
      },
      "date-prev": {
        "key": "date-prev",
        "own": "date-prev",
        "closest": "date-prev",
        "tag": "button",
        "type": "button",
        "name": "Previous day",
        "outline": "solid 2px rgb(31, 41, 51)",
        "boxShadow": "none",
        "parentOutlineVisible": false,
        "focusVisible": true
      },
      "today-button": {
        "key": "today-button",
        "own": "today-button",
        "closest": "today-button",
        "tag": "button",
        "type": "button",
        "name": "Today",
        "outline": "solid 2px rgb(31, 41, 51)",
        "boxShadow": "none",
        "parentOutlineVisible": false,
        "focusVisible": true
      },
      "add-spot": {
        "key": "add-spot",
        "own": "add-spot",
        "closest": "add-spot",
        "tag": "button",
        "type": "button",
        "name": "Add spot",
        "outline": "solid 2px rgb(31, 41, 51)",
        "boxShadow": "none",
        "parentOutlineVisible": false,
        "focusVisible": true
      }
    },
    "log": [
      {
        "key": "app-shell",
        "own": null,
        "closest": "app-shell",
        "tag": "a",
        "type": null,
        "name": "Skip to content",
        "outline": "solid 2px rgb(246, 213, 154)",
        "boxShadow": "none",
        "parentOutlineVisible": false,
        "focusVisible": true
      },
      {
        "key": "date-prev",
        "own": "date-prev",
        "closest": "date-prev",
        "tag": "button",
        "type": "button",
        "name": "Previous day",
        "outline": "solid 2px rgb(31, 41, 51)",
        "boxShadow": "none",
        "parentOutlineVisible": false,
        "focusVisible": true
      },
      {
        "key": "date-input",
        "own": "date-input",
        "closest": "date-input",
        "tag": "input",
        "type": "date",
        "name": "Date to calculate: Sunday, 20 December 2026",
        "outline": "solid 2px rgb(31, 41, 51)",
        "boxShadow": "none",
        "parentOutlineVisible": false,
        "focusVisible": true
      },
      {
        "key": "date-input",
        "own": "date-input",
        "closest": "date-input",
        "tag": "input",
        "type": "date",
        "name": "Date to calculate: Sunday, 20 December 2026",
        "outline": "solid 2px rgb(31, 41, 51)",
        "boxShadow": "none",
        "parentOutlineVisible": false,
        "focusVisible": true
      },
      {
        "key": "date-input",
        "own": "date-input",
        "closest": "date-input",
        "tag": "input",
        "type": "date",
        "name": "Date to calculate: Sunday, 20 December 2026",
        "outline": "solid 2px rgb(31, 41, 51)",
        "boxShadow": "none",
        "parentOutlineVisible": false,
        "focusVisible": true
      },
      {
        "key": "date-input",
        "own": "date-input",
        "closest": "date-input",
        "tag": "input",
        "type": "date",
        "name": "Date to calculate: Sunday, 20 December 2026",
        "outline": "none 3px rgb(31, 41, 51)",
        "boxShadow": "none",
        "parentOutlineVisible": false,
        "focusVisible": false
      },
      {
        "key": "date-next",
        "own": "date-next",
        "closest": "date-next",
        "tag": "button",
        "type": "button",
        "name": "Next day",
        "outline": "solid 2px rgb(31, 41, 51)",
        "boxShadow": "none",
        "parentOutlineVisible": false,
        "focusVisible": true
      },
      {
        "key": "today-button",
        "own": "today-button",
        "closest": "today-button",
        "tag": "button",
        "type": "button",
        "name": "Today",
        "outline": "solid 2px rgb(31, 41, 51)",
        "boxShadow": "none",
        "parentOutlineVisible": false,
        "focusVisible": true
      },
      {
        "key": "add-spot",
        "own": "add-spot",
        "closest": "add-spot",
        "tag": "button",
        "type": "button",
        "name": "Add spot",
        "outline": "solid 2px rgb(31, 41, 51)",
        "boxShadow": "none",
        "parentOutlineVisible": false,
        "focusVisible": true
      }
    ]
  },
  "focusTrap": {
    "stops": 30,
    "escaped": [],
    "names": [
      "editor-city",
      "editor-cityLabel",
      "editor-advanced-toggle",
      "editor-facing",
      "editor-facing-slider",
      "Face North (0° from north)",
      "Face East (90° from north)",
      "Face South (180° from north)",
      "Face West (270° from north)",
      "editor-distance",
      "editor-distance-slider",
      "editor-height",
      "editor-height-slider",
      "editor-cancel",
      "editor-save",
      "editor-close",
      "editor-name"
    ]
  },
  "editor": {
    "controls": [
      {
        "testid": "editor-name",
        "tag": "input",
        "type": "text",
        "label": "Spot name",
        "labelSource": "label",
        "placeholder": "e.g. East balcony"
      },
      {
        "testid": "editor-city",
        "tag": "select",
        "type": "select",
        "label": "City",
        "labelSource": "label",
        "placeholder": null
      },
      {
        "testid": "editor-cityLabel",
        "tag": "input",
        "type": "text",
        "label": "Area label OPTIONAL",
        "labelSource": "label",
        "placeholder": "e.g. Jaipur"
      },
      {
        "testid": "editor-latitude",
        "tag": "input",
        "type": "number",
        "label": "Latitude",
        "labelSource": "label",
        "placeholder": null
      },
      {
        "testid": "editor-longitude",
        "tag": "input",
        "type": "number",
        "label": "Longitude",
        "labelSource": "label",
        "placeholder": null
      },
      {
        "testid": "editor-timezone",
        "tag": "input",
        "type": "text",
        "label": "IANA time zone",
        "labelSource": "label",
        "placeholder": "e.g. Asia/Kolkata"
      },
      {
        "testid": "editor-facing",
        "tag": "input",
        "type": "number",
        "label": "Facing direction",
        "labelSource": "label",
        "placeholder": null
      },
      {
        "testid": "editor-facing-slider",
        "tag": "input",
        "type": "range",
        "label": "Facing direction slider",
        "labelSource": "aria-label",
        "placeholder": null
      },
      {
        "testid": "editor-distance",
        "tag": "input",
        "type": "number",
        "label": "Distance to the opposite wall",
        "labelSource": "label",
        "placeholder": null
      },
      {
        "testid": "editor-distance-slider",
        "tag": "input",
        "type": "range",
        "label": "Distance to the opposite wall slider",
        "labelSource": "aria-label",
        "placeholder": null
      },
      {
        "testid": "editor-height",
        "tag": "input",
        "type": "number",
        "label": "Opposite wall height",
        "labelSource": "label",
        "placeholder": null
      },
      {
        "testid": "editor-height-slider",
        "tag": "input",
        "type": "range",
        "label": "Opposite wall height slider",
        "labelSource": "aria-label",
        "placeholder": null
      }
    ],
    "buttons": [
      {
        "testid": "editor-close",
        "name": "Close editor"
      },
      {
        "testid": "editor-advanced-toggle",
        "name": "Advanced coordinates 26.9124, 75.7873 · Asia/Kolkata"
      },
      {
        "testid": null,
        "name": "Face North (0° from north)"
      },
      {
        "testid": null,
        "name": "Face East (90° from north)"
      },
      {
        "testid": null,
        "name": "Face South (180° from north)"
      },
      {
        "testid": null,
        "name": "Face West (270° from north)"
      },
      {
        "testid": "editor-cancel",
        "name": "Cancel"
      },
      {
        "testid": "editor-save",
        "name": "Save spot"
      }
    ]
  },
  "reducedMotion": {
    "prefersReduced": true,
    "marker": {
      "animationName": "none",
      "animationDuration": "1e-06s",
      "animationIterationCount": "1",
      "transitionDuration": "1e-06s",
      "transitionProperty": "all"
    },
    "activeLongAnimations": []
  }
}
```

## Runtime error log (JSON)

```json
{
  "consoleErrors": [],
  "pageErrors": [],
  "requestFailures": [],
  "httpErrors": []
}
```

## Preconditions & cleanup (JSON)

```json
{
  "preconditions": {
    "at": "2026-12-19T18:53:09.593Z",
    "removedStaleNorthTest": [],
    "resetDemoSpots": [],
    "demoPresent": {
      "East balcony": true,
      "West balcony": true
    },
    "spotCountBefore": 2,
    "error": null
  },
  "cleanup": {
    "at": "2026-12-19T18:55:04.368Z",
    "deletedNorth": [],
    "restoredEast": {
      "spotId": "d1e3b64d-8f33-4bd1-819b-0b6dd4323778",
      "alreadyBaseline": true
    },
    "finalSpots": [
      {
        "spotId": "d1e3b64d-8f33-4bd1-819b-0b6dd4323778",
        "name": "East balcony",
        "facingAzimuthDeg": 90,
        "obstructionDistanceM": 18,
        "obstructionHeightM": 12
      },
      {
        "spotId": "ae5d4e7d-b9ea-4c27-ba2e-64f3e09ab247",
        "name": "West balcony",
        "facingAzimuthDeg": 270,
        "obstructionDistanceM": 18,
        "obstructionHeightM": 12
      }
    ],
    "errors": [],
    "notes": [
      "final spot names: East balcony, West balcony"
    ]
  },
  "viewportMetrics": {
    "desktop1440": {
      "scrollY": 0,
      "scrollWidth": 1440,
      "innerWidth": 1440,
      "bodyScrollWidth": 1440,
      "statusHeading": {
        "top": 128,
        "bottom": 170,
        "left": 437,
        "right": 1231,
        "width": 794,
        "height": 42,
        "visibleFraction": 1,
        "vw": 1440,
        "vh": 900
      },
      "statusBand": {
        "top": 79,
        "bottom": 254,
        "left": 412,
        "right": 1356,
        "width": 944,
        "height": 175,
        "visibleFraction": 1,
        "vw": 1440,
        "vh": 900
      },
      "skyChart": {
        "top": 358,
        "bottom": 625,
        "left": 433,
        "right": 919,
        "width": 486,
        "height": 267,
        "visibleFraction": 1,
        "vw": 1440,
        "vh": 900
      },
      "timeline": {
        "top": 391,
        "bottom": 475,
        "left": 977,
        "right": 1335,
        "width": 358,
        "height": 84,
        "visibleFraction": 1,
        "vw": 1440,
        "vh": 900
      },
      "advice": {
        "top": 177,
        "bottom": 199,
        "left": 437,
        "right": 1111,
        "width": 674,
        "height": 21,
        "visibleFraction": 1,
        "vw": 1440,
        "vh": 900
      },
      "clippedText": []
    },
    "mobile390": {
      "scrollWidth": 390,
      "bodyScrollWidth": 390,
      "innerWidth": 390,
      "innerHeight": 844,
      "scrollY": 0,
      "visible": {
        "status-band": true,
        "status-heading": true,
        "advice-text": true,
        "total-sun": true,
        "sky-chart": true,
        "day-timeline": true,
        "sun-windows": true
      },
      "clippedText": [],
      "touchTargets": {
        "date-prev": {
          "width": 44,
          "height": 44
        },
        "date-next": {
          "width": 44,
          "height": 44
        },
        "today-button": {
          "width": 68,
          "height": 44
        },
        "date-input": {
          "width": 184,
          "height": 44
        },
        "add-spot": {
          "width": 118.7,
          "height": 44
        },
        "spot-card": {
          "width": 252,
          "height": 117
        }
      }
    },
    "mobile360": {
      "scrollWidth": 360,
      "bodyScrollWidth": 360,
      "innerWidth": 360,
      "innerHeight": 800,
      "clippedText": [],
      "screenshot": "qa-artifacts/mobile-360.png"
    }
  }
}
```
