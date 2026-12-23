# Prototype: share image, favicon and search metadata (throwaway)

Question: what do people see of vtvc.nl outside the page itself?

Run: `python3 -m http.server 4322 --directory prototypes/share-and-search`, then open <http://localhost:4322/?variant=A>.

Arrow keys switch the share image, H hides the bar. The search result, feed, chat and tabs are rough stand-ins, not copies of any real product. No record artwork, bird value or other live data appears, since a share image can't follow the music.

Outcome: share image A in the CV green, the V favicon with colours swapping on dark tabs, title "name, role", description "voice", and the CV link is the PDF itself.
Open this outcome: `?variant=A&colour=green&icon=V&tab=adapts&title=role&desc=voice&cv=pdf`.
