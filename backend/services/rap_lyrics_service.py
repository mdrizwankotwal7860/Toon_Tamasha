"""Zero-cost offline multi-variation comedy rap lyric generator.

Supports Hindi (Devanagari), Hinglish, Kannada, and English with randomized punchlines
and beat-friendly short lines, plus matching Devanagari phonetic strings for Hinglish display
when spoken by a Hindi (hi-IN) WinRT voice.
"""

from __future__ import annotations

import random
import time
from typing import Any


TOPIC_HINTS = {
    "attendance": {
        "hinglish": ("74.9 percent pe atka hai meter", "74.9 परसेंट पे अटका है मीटर", "proxy lagwane ke chakkar mein pakda gaya yaar", "प्रॉक्सी लगवाने के चक्कर में पकड़ा गया यार"),
        "hindi": ("चहत्तर दशमलव नौ परसेंट पे अटकी जान", "प्रॉक्सी लगवाने में टीचर ने पकड़ लिया सरेआम"),
        "kannada": ("Attendance 74.9 ide guru tension jasti", "Friend proxy haakiddu sir nodibitru masti"),
        "english": ("My attendance sits at 74.9 percent sharp", "Tried calling proxy and triggered the teacher alarm"),
    },
    "exam": {
        "hinglish": ("Kitab kholi toh seedha neend aa gayi", "किताब खोली तो सीधा नींद आ गई", "Question dekha toh syllabus hi out of world tha", "क्वेश्चन देखा तो सिलेबस ही आउट ऑफ़ वर्ल्ड था"),
        "hindi": ("किताब खोली तो आँखों में नींद आ गई", "सवाल देखा तो पूरी क्लास की साँस रुक गई"),
        "kannada": ("Book open maadidre nidde bandide macha", "Question paper nodi taleyalli zero idea macha"),
        "english": ("Opened the textbook and fell straight asleep", "Saw Question One and forgot even my name"),
    },
    "chai": {
        "hinglish": ("Subah sham bass garam cutting chai chahiye", "सुबह शाम बस गरम कटिंग चाय चाहिए", "Biscuit cup mein doob ke shahid ho gaya", "बिस्कुट कप में डूब के शहीद हो गया"),
        "hindi": ("अदरक वाली चाय बिना दिमाग चालू नहीं होता", "बिस्कुट चाय में गिरा तो दिल रोने लगा"),
        "kannada": ("Ondu masala chai illa andre brain hang aagutte", "Biscuit cup olage biddre heartbreak aagutte"),
        "english": ("Need boiling masala chai just to unlock my brain", "Dropped my biscuit in the cup and cried in the rain"),
    },
    "wifi": {
        "hinglish": ("99 percent pe buffering ghoom rahi hai", "99 परसेंट पे बफ़रिंग घूम रही है", "Router ke paas baitha hoon phir bhi signal gayab", "राउटर के पास बैठा हूँ फिर भी सिग्नल गायब"),
        "hindi": ("निन्यानवे परसेंट पे वीडियो अटक गया", "राउटर रीस्टार्ट करते करते दिन बीत गया"),
        "kannada": ("Buffering 99 percent-alli nintide guru", "Router restart maadi maadi kai novu bantu"),
        "english": ("Stuck at ninety nine percent loading since dawn", "Restarted the router ten times and patience is gone"),
    },
    "wallet": {
        "hinglish": ("Pehli tareekh ko Ambani, paanchvi ko khali jeb", "पहली तारीख़ को अम्बानी, पांचवीं को खाली जेब", "UPI balance dekh ke aankh bhar aayi", "यूपीआई बैलेंस देख के आँख भर आई"),
        "hindi": ("पहली तारीख़ को राजा और चौथी को खाली जेब", "यूपीआई बैलेंस देखा तो स्क्रीन पे सिर्फ़ शून्य मिला"),
        "kannada": ("Month start-alli hero, fourth date-ge zero balance", "UPI open maadidre bank balance full silence"),
        "english": ("Rich on payday, broke before Friday hits", "Checked my UPI app and only saw cricket chirps"),
    },
}

JOKE_VARIATIONS: dict[str, dict[str, list[tuple[str, str]]]] = {
    "hindi": {
        "intros": [
            ("नमस्ते दोस्तों, आज का रियलिटी रैप शुरू होता है: {topic}!", "नमस्ते दोस्तों, आज का रियलिटी रैप शुरू होता है: {topic}!"),
            ("सुनो भाई और बहनों, आज की सबसे बड़ी ट्रेजेडी है {topic}!", "सुनो भाई और बहनों, आज की सबसे बड़ी ट्रेजेडी है {topic}!"),
            ("माइक टेस्ट वन टू थ्री, आज हम रोस्ट करेंगे {topic}!", "माइक टेस्ट वन टू थ्री, आज हम रोस्ट करेंगे {topic}!"),
        ],
        "hooks": [
            ("हाय रे {topic}, तूने तो बैंड बजा दी!", "हाय रे {topic}, तूने तो बैंड बजा दी!"),
            ("ओ मेरे {topic}, बस कर यार अब तो रहम कर!", "ओ मेरे {topic}, बस कर यार अब तो रहम कर!"),
            ("{topic} का चक्कर बाबू भैया, सीधा दिल पे लगता है!", "{topic} का चक्कर बाबू भैया, सीधा दिल पे लगता है!"),
        ],
        "punchlines": [
            ("गूगल से मदद माँगी, उसने समोसे का विज्ञापन दिखा दिया!", "गूगल से मदद माँगी, उसने समोसे का विज्ञापन दिखा दिया!"),
            ("मम्मी बोली — मोबाइल छोड़ दे, वरना चप्पल उड़ेगी हवाई!", "मम्मी बोली — मोबाइल छोड़ दे, वरना चप्पल उड़ेगी हवाई!"),
            ("अलार्म सुबह छह का लगाया था, और नींद खुली दोपहर बारह बजे!", "अलार्म सुबह छह का लगाया था, और नींद खुली दोपहर बारह बजे!"),
        ],
        "endings": [
            ("छोड़ो सब टेंशन, अब ताली बजाओ और रीप्ले दबाओ!", "छोड़ो सब टेंशन, अब ताली बजाओ और रीप्ले दबाओ!"),
            ("बकवास स्टूडियो प्रेज़ेंट्स — कल से पक्का सुधर जाएँगे भाई!", "बकवास स्टूडियो प्रेज़ेंट्स — कल से पक्का सुधर जाएँगे भाई!"),
        ],
    },
    "hinglish": {
        "intros": [
            ("Arre mic check karo bhai, aaj ka hot topic hai {topic}!", "अरे माइक चेक करो भाई, आज का हॉट टॉपिक है {topic}!"),
            ("Oye hostel gang, beat bajao — aaj ka rap hai {topic} pe!", "ओये हॉस्टल गैंग, बीट बजाओ — आज का रैप है {topic} पे!"),
            ("Suno doston, dil thaam lo — aa gaya drama of {topic}!", "सुनो दोस्तों, दिल थाम लो — आ गया ड्रामा ऑफ़ {topic}!"),
        ],
        "hooks": [
            ("Oye {topic}, kyun peeche pada hai yaar!", "ओये {topic}, क्यों पीछे पड़ा है यार!"),
            ("Ek baar aur bolo — {topic} ne sabko hila diya!", "एक बार और बोलो — {topic} ने सबको हिला दिया!"),
            ("Balle balle {topic}, full comedy scene bana diya!", "बल्ले बल्ले {topic}, फुल कॉमेडी सीन बना दिया!"),
        ],
        "punchlines": [
            ("Serious plan banaya tha diary mein, par phone ne do ghante chura liye!", "सीरियस प्लान बनाया था डायरी में, पर फ़ोन ने दो घंटे चुरा लिए!"),
            ("Dost bola chill kar bro, aur khud canteen mein sab samosa kha gaya!", "दोस्त बोला चिल कर ब्रो, और खुद कैंटीन में सब समोसा खा गया!"),
            ("Google pe search kiya solution, toh ad aa gaya double cheese pizza ka!", "गूगल पे सर्च किया सॉल्यूशन, तो ऐड आ गया डबल चीज़ पिज़्ज़ा का!"),
        ],
        "endings": [
            ("Ab haso zor se, full volume bajaao aur video export maaro!", "अब हँसो ज़ोर से, फुल वॉल्यूम बजाओ और वीडियो एक्सपोर्ट मारो!"),
            ("Mic drop bhai log — kal se pakka serious honge, shayad!", "माइक ड्रॉप भाई लोग — कल से पक्का सीरियस होंगे, शायद!"),
        ],
    },
    "kannada": {
        "intros": [
            ("Namaskara Bengaluru, ivattina special comedy rap: {topic}!", "Namaskara Bengaluru, ivattina special comedy rap: {topic}!"),
            ("Hey macha beat haaku, namma story ide {topic} bagge!", "Hey macha beat haaku, namma story ide {topic} bagge!"),
        ],
        "hooks": [
            ("Ayyo {topic}, full confusion guru!", "Ayyo {topic}, full confusion guru!"),
            ("Ondu coffee kodi, {topic} handle maadona!", "Ondu coffee kodi, {topic} handle maadona!"),
        ],
        "punchlines": [
            ("Alarm haakiddu aaru ganteyge, eddiddu hannondu ganteyge!", "Alarm haakiddu aaru ganteyge, eddiddu hannondu ganteyge!"),
            ("Friends karedaaga serious work bittu pani puri tinnakke hodvi!", "Friends karedaaga serious work bittu pani puri tinnakke hodvi!"),
        ],
        "endings": [
            ("Chappale hodi ellaru — idu namma Toon Tamasha blockbuster!", "Chappale hodi ellaru — idu namma Toon Tamasha blockbuster!"),
        ],
    },
    "english": {
        "intros": [
            ("Mic check one two! Tonight's comedy emergency is {topic}!", "Mic check one two! Tonight's comedy emergency is {topic}!"),
            ("Ladies and gentlemen, grab snacks for the tragedy of {topic}!", "Ladies and gentlemen, grab snacks for the tragedy of {topic}!"),
        ],
        "hooks": [
            ("Oh {topic}, why you testing my last brain cell!", "Oh {topic}, why you testing my last brain cell!"),
            ("Say it loud — {topic} turned my routine upside down!", "Say it loud — {topic} turned my routine upside down!"),
        ],
        "punchlines": [
            ("Even my phone battery dropped to one percent watching me try!", "Even my phone battery dropped to one percent watching me try!"),
            ("My brain shouted focus, my stomach ordered extra fries instead!", "My brain shouted focus, my stomach ordered extra fries instead!"),
        ],
        "endings": [
            ("Drop the mic, hit replay, and export that cartoon masterpiece!", "Drop the mic, hit replay, and export that cartoon masterpiece!"),
        ],
    },
}


def generate_comedy_rap_lyrics(topic: str, language: str = "hindi", seed: int | None = None) -> dict[str, Any]:
    """Generate distinct non-repetitive rhythmic comedy lyrics with beat role timings & speech text."""
    clean_topic = (topic or "College Attendance").strip()[:56] or "College Attendance"
    lang = (language or "hindi").lower()
    if lang not in JOKE_VARIATIONS:
        lang = "hindi"

    rng = random.Random(seed if seed is not None else int(time.time() * 1000) % 1_000_000)
    pool = JOKE_VARIATIONS[lang]

    intro_disp, intro_spk = rng.choice(pool["intros"])
    hook_disp, hook_spk = rng.choice(pool["hooks"])
    punch_disp, punch_spk = rng.choice(pool["punchlines"])
    end_disp, end_spk = rng.choice(pool["endings"])

    # Match domain humor keywords when present
    lower_topic = clean_topic.lower()
    matched_hint = None
    for kw, data in TOPIC_HINTS.items():
        if kw in lower_topic or (kw == "wallet" and "paisa" in lower_topic) or (kw == "exam" and "fail" in lower_topic):
            matched_hint = data
            break

    if matched_hint:
        h_tuple = matched_hint[lang]
        if lang == "hinglish":
            v1_disp, v1_spk, v2_disp, v2_spk = h_tuple
        else:
            v1_disp, v2_disp = h_tuple
            v1_spk, v2_spk = v1_disp, v2_disp
    else:
        if lang == "hindi":
            v1_disp = f"सुबह उठते ही {clean_topic} का टेंशन सिर पर सवार!"
            v2_disp = "कहा था पाँच मिनट में करूँगा, पर बीत गए घंटे चार!"
            v1_spk, v2_spk = v1_disp, v2_disp
        elif lang == "hinglish":
            v1_disp = f"Subah uthte hi {clean_topic} ka tension sar pe chadh jaata hai!"
            v2_disp = "Bola tha 5 minute mein karunga, par phone dekh ke 3 ghante waste!"
            v1_spk = f"सुबह उठते ही {clean_topic} का टेंशन सिर पर चढ़ जाता है!"
            v2_spk = "बोला था पाँच मिनट में करूँगा, पर फ़ोन देख के तीन घंटे वेस्ट!"
        elif lang == "kannada":
            v1_disp = f"Prati dina {clean_topic} nodidre tale tirugutte guru!"
            v2_disp = "Plan madiddu full serious, aadre canteen-alli time waste!"
            v1_spk, v2_spk = v1_disp, v2_disp
        else:
            v1_disp = f"Every morning starts with {clean_topic} wrecking my peace!"
            v2_disp = "Promised I would finish early, then scrolled shorts for three hours!"
            v1_spk, v2_spk = v1_disp, v2_disp

    segments = [
        {"id": "intro", "role": "Funny Intro", "text": intro_disp.format(topic=clean_topic), "speakText": intro_spk.format(topic=clean_topic), "rate": 0.98, "pitch": 1.04, "pauseBeforeSec": 0.25},
        {"id": "verse1", "role": "Rhythmic Bar 1", "text": v1_disp, "speakText": v1_spk, "rate": 1.12, "pitch": 1.0, "pauseBeforeSec": 0.15},
        {"id": "verse2", "role": "Rhythmic Bar 2", "text": v2_disp, "speakText": v2_spk, "rate": 1.15, "pitch": 1.02, "pauseBeforeSec": 0.12},
        {"id": "hook", "role": "Catchy Hook", "text": hook_disp.format(topic=clean_topic), "speakText": hook_spk.format(topic=clean_topic), "rate": 1.14, "pitch": 1.08, "pauseBeforeSec": 0.18},
        {"id": "punchline", "role": "Unexpected Punchline", "text": punch_disp, "speakText": punch_spk, "rate": 1.04, "pitch": 1.12, "pauseBeforeSec": 0.42},
        {"id": "ending", "role": "Funny Ending", "text": end_disp, "speakText": end_spk, "rate": 1.06, "pitch": 1.0, "pauseBeforeSec": 0.2},
    ]

    return {
        "title": f"{clean_topic} — Comedy Rap",
        "topic": clean_topic,
        "language": lang,
        "sourceBadge": "Offline Rhythmic Comedy Lyrics Generator (Zero Paid API)",
        "segments": segments,
    }
