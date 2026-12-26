/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-afac4cd2'], (function (workbox) { 'use strict';

  importScripts("/sw-notifications.js");
  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "worker.js",
    "revision": "4b34a9a2529d1dbd5c493c07ddef8936"
  }, {
    "url": "sw-notifications.js",
    "revision": "6df6a434e7dfb08ac6d04818b8d8f7ec"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "9cf70cfbe0e42f5442eca569e79eaaf9"
  }, {
    "url": "pwa-512x512.png",
    "revision": "a1e9ed410839c09b8a85df5292d0841c"
  }, {
    "url": "pwa-192x192.png",
    "revision": "9e88338a4a10da36987c88d7aac1ac15"
  }, {
    "url": "index.html",
    "revision": "b07e05fbd8faaaa74d0d59d5de97271a"
  }, {
    "url": "icon.svg",
    "revision": "c76990148cbb8d05ad6d70fdac60264f"
  }, {
    "url": "badge-unlock.mp3",
    "revision": "cc022022fe94647809384dd0f8a06a9e"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "a3d4bffdf2a628118105cc1475d6346a"
  }, {
    "url": "images/body-right.png",
    "revision": "9cd14b670b1e600f20bb7774378eb697"
  }, {
    "url": "images/body-left.png",
    "revision": "4ba1da60f355fac8e9b17ed5c42b8f2b"
  }, {
    "url": "images/body-front.png",
    "revision": "2f26ca4a428d33eda6cb33ebf937ce70"
  }, {
    "url": "images/body-back.png",
    "revision": "18687437111d1e69eeafbf2ba484983f"
  }, {
    "url": "assets/yoga-BCc24NjH.png",
    "revision": null
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/web-BLtGKXXh.js",
    "revision": null
  }, {
    "url": "assets/triceps_exercise_2k_nobg-Dod69dRO.png",
    "revision": null
  }, {
    "url": "assets/triceps-DYiSgk5C.png",
    "revision": null
  }, {
    "url": "assets/shoulder-Cn3yQLYn.png",
    "revision": null
  }, {
    "url": "assets/person_doing_squats_with_dumbbells_nobg-Cf0jqu5X.png",
    "revision": null
  }, {
    "url": "assets/legs_squat_red_nobg-BL6-iH1U.png",
    "revision": null
  }, {
    "url": "assets/legs-BIU3zshV.png",
    "revision": null
  }, {
    "url": "assets/index-nrnWARV6.js",
    "revision": null
  }, {
    "url": "assets/index-aonQH6zs.css",
    "revision": null
  }, {
    "url": "assets/home_workout-DlHxA7el.png",
    "revision": null
  }, {
    "url": "assets/full_body-CL-lXRZv.png",
    "revision": null
  }, {
    "url": "assets/forearms_exercise_2k_nobg-NmFsCJ2H.png",
    "revision": null
  }, {
    "url": "assets/forearms-BTAki1c5.png",
    "revision": null
  }, {
    "url": "assets/crossfit_exercise_2k_nobg-Bloy-Ms7.png",
    "revision": null
  }, {
    "url": "assets/crossfit-OIBOFMTy.png",
    "revision": null
  }, {
    "url": "assets/chest_exercise_2k_nobg-C8kRN6Yt.png",
    "revision": null
  }, {
    "url": "assets/chest-CcugN5ie.png",
    "revision": null
  }, {
    "url": "assets/cardio_exercise_2k_nobg-U0rtoeT2.png",
    "revision": null
  }, {
    "url": "assets/biceps-CONjCopi.png",
    "revision": null
  }, {
    "url": "assets/bicep_exercise_2k_nobg-B8OYoq_1.png",
    "revision": null
  }, {
    "url": "assets/back-D0haEsQW.png",
    "revision": null
  }, {
    "url": "assets/abdomen-BoamDWD4.png",
    "revision": null
  }, {
    "url": "assets/Cardio-d5PmwmEy.png",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "a3d4bffdf2a628118105cc1475d6346a"
  }, {
    "url": "badge-unlock.mp3",
    "revision": "cc022022fe94647809384dd0f8a06a9e"
  }, {
    "url": "icon.svg",
    "revision": "c76990148cbb8d05ad6d70fdac60264f"
  }, {
    "url": "pwa-192x192.png",
    "revision": "9e88338a4a10da36987c88d7aac1ac15"
  }, {
    "url": "pwa-512x512.png",
    "revision": "a1e9ed410839c09b8a85df5292d0841c"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "9cf70cfbe0e42f5442eca569e79eaaf9"
  }, {
    "url": "sw-notifications.js",
    "revision": "6df6a434e7dfb08ac6d04818b8d8f7ec"
  }, {
    "url": "worker.js",
    "revision": "4b34a9a2529d1dbd5c493c07ddef8936"
  }, {
    "url": "images/body-back.png",
    "revision": "18687437111d1e69eeafbf2ba484983f"
  }, {
    "url": "images/body-front.png",
    "revision": "2f26ca4a428d33eda6cb33ebf937ce70"
  }, {
    "url": "images/body-left.png",
    "revision": "4ba1da60f355fac8e9b17ed5c42b8f2b"
  }, {
    "url": "images/body-right.png",
    "revision": "9cd14b670b1e600f20bb7774378eb697"
  }, {
    "url": "manifest.webmanifest",
    "revision": "636b2a790c096796c0235313c195a731"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("/index.html"), {
    denylist: [/^\/api\//, /^\/auth\//, /^\/__\//, /^\/assets\//]
  }));
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
