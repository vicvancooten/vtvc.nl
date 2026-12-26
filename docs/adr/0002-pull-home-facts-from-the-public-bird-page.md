# Pull home facts from the public bird page

The site needs two approved home facts: the last bird heard and species today. Vic's public bird page already publishes a data file that holds both, so the site's timer reads that file and keeps only the approved facts. We chose this over pushing from Home Assistant because it needs no home automation, no secret and no public write endpoint, and it cannot leak anything that is not public already. Nothing at home is opened up for the site.

## Considered Options

- **Push from Home Assistant**: only approved values would leave the house by this route, and it would not depend on the bird page. It costs a home automation, a secret to manage and a write endpoint to protect, all for data that is already public.

## Consequences

- The site knows only the facts named in its code. Unknown fields are never passed on, so every new home fact needs a code change.
- A list of birds, keyed on scientific name, is the allow list. A species that is not on it is neither shown nor counted. A listed one is called what the bird page's file calls it, so that the site and the bird page agree.
- The file contains detection times. The site keeps one, the time of the last bird, to know when the Signal expires. It never reaches a browser.
- The file format is not documented as stable. If it changes or the page is down, the last known values stay until they expire.
- This route is only for data that is already public. A home fact that is not public has to be pushed out from home, which is designed when the first one is approved.
