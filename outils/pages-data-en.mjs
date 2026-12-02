/* English pages (search): /en/ and one page per occasion, written for an English-speaking audience (not word-for-word
   translations of the French pages). Each page has its French counterpart (fr), for the hreflang links and the language switch.
   Second person, neutral wording (no gendered roles), no arrows nor « · » (skill ose-design). The sample invitation uses the
   template's question and message from lang/en.json. After any change: node outils/pages.mjs (the test bench checks the pages are up to date). */

export const MISE_A_JOUR_EN = "2026-12-03"; // date of the English pages, for sitemap.xml

/* Questions shared by every English page (after the page's own questions) */
export const FAQ_COMMUNE_EN = [
  ["Is it really free?", "Yes. Ose Demander is free, with no account and no ads."],
  ["Can they say no?", "Yes. The No button plays hide-and-seek for a moment, but a “Say no, for real” link always shows up: saying yes is never mandatory."],
  ["How do I get the answer?", "Through the app you pick when creating the invitation: WhatsApp, SMS, Snapchat, Instagram or Messenger. The answer is already written, they just tap send."],
  ["Is my information stored?", "Nothing is ever stored online unencrypted. The invitation lives in its link; with a short link, it is encrypted on your device and only that link can open it."]
];

/* Home page of the English site */
export const ACCUEIL_EN = {
  path: "en", fr: "",
  title: "Animated invitations you send by message | Ose Demander",
  description: "Create a free animated invitation and send it by text: the envelope opens, the No button fights back, and they answer in one tap. No account, no ads.",
  h1: "Got something to ask? Do it differently.",
  lead: "Ose Demander turns a simple question into a little moment: an envelope to open, a question to answer, and a No button that fights back… a little. Pick a template, add your names, and your link is ready in seconds. A real no is always possible.",
  ideesTitre: "Ideas for your next invitation",
  pourquoiTitre: "Why people use it",
  pourquoi: [
    "It turns a plain text into a moment they will remember, and screenshot.",
    "The No button dodges, shrinks or begs, but a polite way to say no is always there.",
    "Free, with no account to create and no ads.",
    "Private by design: the invitation lives in its link, encrypted when the link is short.",
    "Works on any phone, in any browser, and as an app you can install."
  ],
  etapes: [
    "Pick a template: a date, a birthday, a holiday dinner, a big question.",
    "Add both your names, the day, the time and the place, or keep some of it a surprise.",
    "Send the link by message or as an image with a QR code. Their answer reaches you in one tap."
  ],
  faq: [
    ["Do I need to download anything?", "No. Ose Demander works in your browser. You can also install it on your home screen, like an app."],
    ["Can I invite a whole group?", "Yes. Choose “Several people” when you create the invitation: one link for everyone, and you read the answers with your organizer link."]
  ],
  fin: "Your question starts here"
};

export const PAGES_EN = [
  {
    path: "en/valentines-day-invitation", fr: "invitation-saint-valentin", tpl: "valentin", label: "Valentine's Day",
    title: "Animated Valentine's Day invitation, free | Ose Demander",
    description: "Ask your Valentine with an animated invitation you send by text: a beating heart, a No button that fights back, an answer in one tap. Free, no account needed.",
    h1: "A Valentine's Day invitation that makes them smile",
    lead: "Asking someone out for February 14th feels sweeter with a little surprise. With Ose Demander, you create it in minutes: the envelope opens, a heart starts beating, and the question appears. The No button fights back a little, but a real no is always possible.",
    ideesTitre: "Valentine's Day ideas",
    fin: "Your Valentine's Day starts here",
    idees: [
      "A candlelit dinner, out or at home, with the menu kept as a surprise.",
      "A date that feels like the two of you: a movie, ice skating, a concert or a sunset walk.",
      "A plan in several steps, each one revealed at its own time on the day.",
      "A weekend away, with just one hint: “Pack a little bag”.",
      "A message hidden until they say yes, to tell them what really matters."
    ],
    exemple: { de: "Alex", pour: "Jamie", note: "You can change every word: keep the example or write your own." },
    etapes: [
      "Pick the Valentine's Day template, then add your name and theirs.",
      "Add the day, the time and what you have planned, or keep it a surprise until the end.",
      "Send the link by message, or as an image with a QR code. Their answer reaches you in one tap."
    ],
    faq: [
      ["Can I keep the place a secret?", "Yes. The place, the plan or the message can stay a surprise, or be revealed at the time you choose, with a countdown."],
      ["When should I send it?", "A few days before February 14th gives them time to plan. The Valentine's Day template shows up on the home page from January, and stays available all year from this page."]
    ]
  },
  {
    path: "en/birthday-invitation", fr: "invitation-anniversaire", tpl: "monanniv", label: "Birthday",
    title: "Animated birthday invitation, free | Ose Demander",
    description: "Create an animated birthday invitation to send by text: a cake, flickering candles, a No button that fights back and an answer in one tap. Free, no account needed.",
    h1: "A birthday invitation people actually want to open",
    lead: "Whether it's your birthday or someone you love, an animated invitation sets the mood: the envelope opens, the candles flicker, and every guest answers in one tap. The No button fights back a little, but a real no is always possible.",
    autresIntro: "For someone else's birthday:",
    autresModeles: [["annivfam", "A family birthday"], ["annivamour", "My love's birthday"]],
    ideesTitre: "Birthday party ideas",
    fin: "Your birthday starts here",
    idees: [
      "A party at your place, with an end time so everyone can plan their night.",
      "A restaurant or a bar, with the address and a link to the map.",
      "A surprise party for someone close, with “Not a word!” in the message.",
      "A day in several steps: an activity, dinner, then the rest as a surprise.",
      "Several dates to choose from, to bring as many people together as possible."
    ],
    exemple: { de: "Charlie", pour: "Sam", note: "You can change every word: keep the example or write your own." },
    etapes: [
      "Pick the My birthday template, then add your name and your guest's.",
      "Add the day, the time and the place, or suggest a few dates to choose from.",
      "Send the link by message, or as an image with a QR code. Their answer reaches you in one tap."
    ],
    faq: [
      ["What about someone else's birthday?", "Pick “A family birthday” or “My love's birthday”: the question and the mood adapt."],
      ["Can I invite more than one person?", "Yes. Choose “Several people” for one link for the whole group, or create one invitation per person so each one feels personal."]
    ]
  },
  {
    path: "en/christmas-dinner-invitation", fr: "invitation-repas-de-noel", tpl: "noel", label: "Christmas dinner",
    title: "Christmas dinner invitation, animated and free | Ose Demander",
    description: "Invite your loved ones to Christmas dinner with an animated invitation you send by text: a tree that lights up, a No button that fights back. Free, no account.",
    h1: "A warm invitation to Christmas dinner",
    lead: "Christmas dinner takes some planning: who's coming, what time, who brings dessert. A festive invitation makes the news feel like the start of the holidays. With Ose Demander, you create it in minutes: the envelope opens, the tree lights up, and everyone answers in one tap.",
    ideesTitre: "Ideas for your Christmas dinner",
    fin: "Your Christmas dinner starts here",
    idees: [
      "Dinner on Christmas Eve or lunch on Christmas Day, with the time and address made clear.",
      "A dish or dessert to bring, noted in the details, so everyone pitches in.",
      "A Secret Santa gift exchange, announced in the message.",
      "A few time slots to choose from, to find the moment that works for everyone.",
      "One invitation per person, with their name, so each one feels special."
    ],
    exemple: { de: "Alex", pour: "Lou", note: "You can change every word: keep the example or write your own." },
    etapes: [
      "Pick the Christmas template, then add your name and your guest's.",
      "Add the day, the time and the place, or suggest a few time slots to choose from.",
      "Send the link by message, or as an image with a QR code. Their answer reaches you in one tap."
    ],
    faq: [
      ["Can I invite the whole family at once?", "Yes. Choose “Several people” for one link for everyone: each person answers with their name, and you see who's coming."],
      ["When should I send it?", "Two to three weeks before Christmas gives everyone time to plan. The template shows up on the home page in November and December, and stays available all year from this page."]
    ]
  },
  {
    path: "en/new-years-eve-invitation", fr: "invitation-reveillon-nouvel-an", tpl: "reveillon", label: "New Year's Eve",
    title: "New Year's Eve party invitation, animated | Ose Demander",
    description: "Invite friends to ring in the New Year with an animated invitation: a clock ticking toward midnight, glitter, a No button that fights back. Free, no account.",
    h1: "An invitation to ring in the New Year together",
    lead: "Ending the year together takes a bit of planning: the place, the time, the dress code, who brings what. Send an invitation that sets the tone for the night: the envelope opens, the clock ticks toward midnight, and the answer comes in one tap. A real no is always possible.",
    ideesTitre: "New Year's Eve ideas",
    fin: "Your New Year's Eve starts here",
    idees: [
      "A themed party, with the dress code in the message.",
      "Dinner at home, then the midnight countdown, together.",
      "A night out to watch the fireworks, with the meeting point in the details.",
      "A plan in steps: drinks, dinner, midnight, and a surprise for what comes next.",
      "A secret location, revealed on the 31st at the time you choose."
    ],
    exemple: { de: "Noa", pour: "Eden", note: "You can change every word: keep the example or write your own." },
    etapes: [
      "Pick the New Year's Eve template, then add your name and your guest's.",
      "Add the time and the place, or keep them secret until the moment you choose.",
      "Send the link by message, or as an image with a QR code. Their answer reaches you in one tap."
    ],
    faq: [
      ["Can I keep the plan a secret?", "Yes. Each step of the plan can stay a surprise, or be revealed at the time you choose, with a countdown."],
      ["When should I send it?", "Early December: end-of-year calendars fill up fast. The template shows up on the home page in December and early January, and stays available all year from this page."]
    ]
  },
  {
    path: "en/wedding-party-proposal", fr: "demande-temoin-mariage", tpl: "temoin", label: "Wedding party proposal",
    title: "Best man or maid of honor proposal, animated | Ose Demander",
    description: "Ask your best man, maid of honor or wedding witness with an animated proposal: rings that sway, a No button that fights back, a reply in one tap. Free, no account.",
    h1: "Ask someone to stand by your side, in style",
    lead: "Choosing your best man, maid of honor or witness tells someone how much they mean to you. Instead of a plain text, send a proposal they will remember: the envelope opens, the rings sway, and the big question appears. A real no is always possible, kindly.",
    ideesTitre: "Ideas for your proposal",
    fin: "Your wedding party starts here",
    idees: [
      "A dinner or a drink together, to ask in person after the invitation.",
      "A personal message hidden until they say yes, to tell them why it's them.",
      "A shared memory as a hint: where you met, a photo, a song.",
      "A little gift box for the day you meet, announced as a surprise.",
      "The wedding date in the invitation, so they can answer knowing everything."
    ],
    exemple: { de: "Sam", pour: "Charlie", note: "You can change every word: keep the example or write your own." },
    etapes: [
      "Pick the Wedding party template, then add your name and theirs.",
      "Add a time to talk, or the wedding date, and a personal message.",
      "Send the link by message, or as an image with a QR code. Their answer reaches you in one tap."
    ],
    faq: [
      ["Can I ask several people?", "Yes. Create one invitation per person, with their name, so every proposal stays personal. “Duplicate”, in “My invitations”, saves you time."],
      ["What if they say no?", "That's possible, and that's okay: they can say no for real, with a kind message already written that they can change."]
    ]
  },
  {
    path: "en/godparent-proposal", fr: "demande-parrain-marraine", tpl: "parrain", label: "Godparent proposal",
    title: "Ask someone to be a godparent, gently | Ose Demander",
    description: "Ask someone dear to be your child's godparent with a gentle animated invitation: a mobile that turns, a No button that fights back. Free, no account needed.",
    h1: "Ask someone to be a godparent, gently",
    lead: "Asking someone to become a godparent means giving them a special place in a child's life. A thoughtful invitation makes the moment unforgettable: the envelope opens, the mobile turns above the crib, and the question appears. A real no is always possible.",
    ideesTitre: "Ideas for your proposal",
    fin: "Your godparent proposal starts here",
    idees: [
      "A message hidden until they say yes, to tell them why they matter to you.",
      "A visit to meet the baby, announced as a simple afternoon tea.",
      "A small symbolic gift, kept as a surprise until you meet.",
      "The date of the christening or ceremony, if it's already set.",
      "A proposal from both parents, signed together."
    ],
    exemple: { de: "Camille", pour: "Alex", note: "You can change every word: keep the example or write your own." },
    etapes: [
      "Pick the Godparent template, then add your name and theirs.",
      "Add a time to meet, or the date of the ceremony, and a personal message.",
      "Send the link by message, or as an image with a QR code. Their answer reaches you in one tap."
    ],
    faq: [
      ["Does it have to be a religious ceremony?", "No. Being a godparent can be religious, civil or simply symbolic: the invitation fits every situation."],
      ["The baby isn't born yet: is it too early?", "Not at all: many parents ask during the pregnancy. Just suggest a time to talk about it in person."]
    ]
  }
];
