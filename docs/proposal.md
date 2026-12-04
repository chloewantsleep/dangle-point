# Dangle Point

**Proposal and critical position**

Every link is a pointer. It holds an address and promises that something is there. In programming, a *dangling pointer* is a pointer whose target has been freed: the memory is gone, but the pointer keeps the address and points at nothing. The web is full of them. A bookmark, a citation, a tab left open for a week: each points to a place someone else maintains, and nobody tells the pointer when that place stops existing.

![Point, dangled-point and dangle](diagrams/states.svg)

**Context**

Pew Research (2024) found that about 38% of web pages that existed in 2013 were gone by 2023, and that roughly a quarter of all pages that existed at some point in that decade are no longer accessible. More than half of Wikipedia articles have at least one dead reference link. Zittrain et al. (2014) found that about half of the URLs cited in U.S. Supreme Court opinions no longer lead to the original material; in law journals the figure is around 70%. Whole places vanish at once: GeoCities closed in 2009 and survives only in part, because Archive Team saved it, and in 2019 Myspace lost roughly twelve years of uploaded music in a server migration.

This was a choice. Ted Nelson's Xanadu imagined two-way links, where a page knows it is being referenced, so links could not break. The Web chose one-way links: simple and easy to use, with link rot as the price. That is exactly the dangling pointer, a reference that cannot know its object has been freed. In 1998 Tim Berners-Lee asked everyone to keep their addresses ("Cool URIs don't change"). The request did not hold.

**Critical position**

Wendy Hui Kyong Chun (*Programmed Visions*, 2011) calls digital media the *enduring ephemeral*: digital memory is not storage but constant regeneration. A page does not sit somewhere waiting. It exists while it is being regenerated: served, loaded, pointed at. A page nobody opens is, in practice, already fading. A dangling pointer is what happens when regeneration stops.

![A page is there only while it is pointed at](diagrams/regenerate.svg)

Engineers have a name for a system that keeps running with a faulted component or a lost connection: *degraded mode*, persistent reduced operation, as opposed to a momentary error or a complete failure. The web has been in degraded mode for decades. Browsers do not admit it. History is a flat list that treats every page as permanent; tabs sit side by side as if they had no origin; a dead link appears only at the moment of failure, as *page not found*, framed as the user's problem.

I take the position that the web is not a library but a fabric of pointers, and that what matters about a pointer is the relationship it records, not the content it retrieves. When content disappears, the relationship does not. It dangles. Interfaces that hide this produce a false sense of permanence, and a quiet loss of responsibility for what we cite, save and send.

**The project**

Dangle Point is a web browser built around one verb, **dangle**, and its partner, **point**. Every link you follow is drawn as red yarn from the page you were on to the page it led to. When an address leads nowhere, its card loses a pin, hangs crooked, falls and fades; the yarn stays, pointing at the empty place. A history side panel records each pointer as it is made, and expands into List, Web and Page views of twelve years of real addresses, already checked against the live web and the Wayback Machine. Yarn, pins and falling cards make the tension of a link visible at a glance; the interface is deliberately a little slow, because noticing needs time.

Can a browser remember *why* we arrived somewhere, not only *that* we did? Can seeing loss change what we choose to keep? Dangle Point does not fix link rot. It asks us to look at it, and to notice how much of what we know hangs by a thread.
