"""Per-song musical arrangements, scales, tempos & Devanagari/English phrasing for all remaining 9 Toon Tamasha songs.

Exam Wala Gaana remains defined separately inside melody_singing_service.py so Phase 1 stays untouched.
Every song below gets its own original melody contour matched to its backing style key & natural register.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class NoteSpec:
    midi: float
    rel_beats: float


@dataclass(frozen=True)
class SubPhraseSpec:
    line_idx: int
    speak: str
    pause_after: float
    notes: tuple[NoteSpec, ...]


@dataclass(frozen=True)
class SongArrangement:
    song_id: str
    backing_style: str  # Matches generate_audio_assets._build_dance_track styles
    bpm: float
    language_prefix: str  # "hi" or "en"
    speak_rate: float
    extra_sustain_sec: float
    subphrases: tuple[SubPhraseSpec, ...]


def _notes(*pairs: tuple[float, float]) -> tuple[NoteSpec, ...]:
    return tuple(NoteSpec(m, b) for m, b in pairs)


# Register guide (all shifted -12 inside male TD-PSOLA synthesis):
# - Hemant (hi-IN, ~164 Hz): 62(D3=146.8), 63(Eb3=155.6), 64(E3=164.8), 65(F3=174.6), 67(G3=196.0), 68(Ab3=207.7)
# - Mark   (en-US, ~142 Hz): 60(C3=130.8), 62(D3=146.8), 64(E3=164.8), 65(F3=174.6)

SONG_ARRANGEMENTS: dict[str, SongArrangement] = {
    # 1. Attendance Anthem — Funny Rap Groove (C Minor Pentatonic: D3/Eb3/F3/G3, 118 BPM)
    "attendance_anthem": SongArrangement(
        song_id="attendance_anthem",
        backing_style="robot",
        bpm=118.0,
        language_prefix="hi",
        speak_rate=0.95,
        extra_sustain_sec=0.18,
        subphrases=(
            SubPhraseSpec(0, "सुबह आठ बजे का लेक्चर,", 0.14, _notes((63, 0.9), (65, 1.0), (67, 1.1), (65, 1.0))),
            SubPhraseSpec(0, "अलार्म भी स्नूज़ हो गया!", 0.34, _notes((67, 0.9), (65, 0.9), (63, 1.0), (62, 1.3))),
            SubPhraseSpec(1, "चहत्तर दशमलव नौ परसेंट पे,", 0.14, _notes((63, 0.9), (63, 1.0), (65, 1.1), (67, 1.1))),
            SubPhraseSpec(1, "पूरा फ्यूचर अटक गया!", 0.34, _notes((68, 1.0), (67, 0.9), (65, 1.0), (63, 1.3))),
            SubPhraseSpec(2, "दोस्त को बोला प्रॉक्सी लगा दे,", 0.14, _notes((63, 0.9), (67, 1.0), (68, 1.1), (65, 1.0))),
            SubPhraseSpec(2, "टीचर ने पकड़ लिया!", 0.34, _notes((65, 0.9), (63, 1.0), (65, 0.9), (62, 1.3))),
            SubPhraseSpec(3, "मेडिकल सर्टिफिकेट ढूँढो भाई,", 0.14, _notes((63, 1.0), (65, 1.0), (67, 1.1), (68, 1.0))),
            SubPhraseSpec(3, "सेमेस्टर खत्म हो गया!", 0.42, _notes((67, 0.9), (65, 0.9), (63, 1.0), (62, 1.4))),
        ),
    ),
    # 2. Mummy Ka Dar — Bollywood Comedy (C Bhairav: D3/E3/F3/G3/Ab3, 128 BPM)
    "mummy_ka_dar": SongArrangement(
        song_id="mummy_ka_dar",
        backing_style="bollywood",
        bpm=128.0,
        language_prefix="hi",
        speak_rate=0.93,
        extra_sustain_sec=0.22,
        subphrases=(
            SubPhraseSpec(0, "टिफ़िन भूल गए घर पे,", 0.15, _notes((67, 0.9), (68, 1.0), (67, 1.0), (65, 1.1))),
            SubPhraseSpec(0, "फ़ोन पे तीन मिस्ड कॉल आ गए!", 0.35, _notes((65, 0.9), (64, 0.9), (65, 1.0), (67, 1.3))),
            SubPhraseSpec(1, "मम्मी की नज़र सी सी टी वी से भी,", 0.15, _notes((64, 0.9), (65, 1.0), (68, 1.1), (67, 1.0))),
            SubPhraseSpec(1, "ज़्यादा तेज़ है भाई!", 0.35, _notes((67, 0.9), (65, 1.0), (64, 1.0), (62, 1.3))),
            SubPhraseSpec(2, "कमरा साफ़ कर लो जल्दी, वरना,", 0.15, _notes((62, 0.9), (64, 1.0), (67, 1.1), (68, 1.0))),
            SubPhraseSpec(2, "उड़ती चप्पल आने वाली है,", 0.35, _notes((68, 1.0), (67, 0.9), (65, 1.0), (64, 1.3))),
            SubPhraseSpec(3, "सॉरी मम्मी, आज से सब्ज़ी भी,", 0.15, _notes((62, 0.9), (65, 1.0), (68, 1.1), (65, 1.0))),
            SubPhraseSpec(3, "बिना नखरे खा लूँगा!", 0.42, _notes((67, 0.9), (65, 0.9), (64, 0.9), (62, 1.4))),
        ),
    ),
    # 3. Paisa Kahan Gaya — Sad Comedy (A Minor / C Major slow ballad, 72 BPM)
    "paisa_kahan_gaya": SongArrangement(
        song_id="paisa_kahan_gaya",
        backing_style="slowmotion",
        bpm=72.0,
        language_prefix="hi",
        speak_rate=0.89,
        extra_sustain_sec=0.30,
        subphrases=(
            SubPhraseSpec(0, "पहली तारीख़ को जेब भरी थी,", 0.16, _notes((67, 1.0), (65, 1.0), (64, 1.1), (62, 1.1))),
            SubPhraseSpec(0, "दोस्तों को पार्टी दे आया!", 0.38, _notes((64, 0.9), (65, 1.0), (64, 1.0), (62, 1.4))),
            SubPhraseSpec(1, "चाय, समोसा, मोमोज़ में,", 0.16, _notes((64, 1.0), (67, 1.0), (65, 1.1), (64, 1.0))),
            SubPhraseSpec(1, "पूरा बजट बह गया!", 0.38, _notes((67, 0.9), (65, 1.0), (64, 1.1), (62, 1.3))),
            SubPhraseSpec(2, "यू पी आई देखा तो स्क्रीन पर,", 0.16, _notes((62, 0.9), (64, 1.0), (65, 1.1), (67, 1.1))),
            SubPhraseSpec(2, "बड़ा ज़ीरो चमक रहा!", 0.38, _notes((67, 1.0), (65, 0.9), (64, 1.0), (62, 1.4))),
            SubPhraseSpec(3, "अब दोस्त बोलते हैं भाई आज तू ट्रीट दे,", 0.16, _notes((62, 0.9), (65, 1.0), (67, 1.1), (64, 1.0))),
            SubPhraseSpec(3, "रोना आ रहा!", 0.44, _notes((65, 1.0), (64, 1.0), (62, 1.2), (62, 1.5))),
        ),
    ),
    # 4. Hostel Life — Desi Celebration (D Minor / Dorian tumbi bounce: D3/E3/F3/G3, 136 BPM)
    "hostel_life": SongArrangement(
        song_id="hostel_life",
        backing_style="bhangra",
        bpm=136.0,
        language_prefix="hi",
        speak_rate=0.94,
        extra_sustain_sec=0.22,
        subphrases=(
            SubPhraseSpec(0, "केटल में मैगी और,", 0.14, _notes((62, 0.9), (65, 1.0), (67, 1.1), (65, 1.0))),
            SubPhraseSpec(0, "बकेट में ठंडा पानी!", 0.34, _notes((67, 1.0), (65, 0.9), (64, 1.0), (62, 1.3))),
            SubPhraseSpec(1, "मेरी हुडी पहन के घूमे,", 0.14, _notes((65, 0.9), (67, 1.0), (65, 1.0), (64, 1.1))),
            SubPhraseSpec(1, "पूरी हॉस्टल कॉलोनी!", 0.34, _notes((64, 0.9), (65, 1.0), (67, 1.1), (65, 1.3))),
            SubPhraseSpec(2, "मेस का खाना देख के,", 0.14, _notes((62, 0.9), (64, 1.0), (65, 1.0), (67, 1.1))),
            SubPhraseSpec(2, "आँख भर आती है यार,", 0.34, _notes((67, 1.0), (65, 0.9), (64, 1.0), (62, 1.3))),
            SubPhraseSpec(3, "पर दोस्तों के साथ हर रात,", 0.14, _notes((62, 0.9), (65, 1.0), (67, 1.1), (64, 1.0))),
            SubPhraseSpec(3, "लगती है त्योहार!", 0.42, _notes((67, 1.0), (65, 0.9), (64, 1.0), (62, 1.4))),
        ),
    ),
    # 5. Breakup Comedy — Sad Comedy (A Minor / C Major dramatic sigh, 72 BPM)
    "breakup_comedy": SongArrangement(
        song_id="breakup_comedy",
        backing_style="slowmotion",
        bpm=72.0,
        language_prefix="hi",
        speak_rate=0.90,
        extra_sustain_sec=0.28,
        subphrases=(
            SubPhraseSpec(0, "भेजी थी शायरी लिख कर,", 0.16, _notes((64, 1.0), (67, 1.1), (65, 1.0), (64, 1.0))),
            SubPhraseSpec(0, "उसने सिर्फ़ हम्म जवाब दिया!", 0.36, _notes((65, 0.9), (64, 1.0), (62, 1.1), (62, 1.3))),
            SubPhraseSpec(1, "बोली तू भाई जैसा है,", 0.16, _notes((62, 0.9), (65, 1.1), (67, 1.0), (65, 1.0))),
            SubPhraseSpec(1, "दिल मेरा म्यूट हो गया!", 0.36, _notes((67, 0.9), (65, 1.0), (64, 1.0), (62, 1.4))),
            SubPhraseSpec(2, "सैड गाने लगा के मैं,", 0.16, _notes((62, 0.9), (65, 1.0), (67, 1.1), (64, 1.0))),
            SubPhraseSpec(2, "आलू भुजिया खा रहा हूँ,", 0.36, _notes((64, 0.9), (65, 1.0), (64, 1.0), (62, 1.3))),
            SubPhraseSpec(3, "दर्द बहुत है दोस्त, पर समोसे में,", 0.16, _notes((62, 0.9), (64, 1.0), (67, 1.1), (65, 1.0))),
            SubPhraseSpec(3, "एक्स्ट्रा चटनी ले रहा हूँ!", 0.44, _notes((67, 0.9), (65, 1.0), (64, 1.0), (62, 1.4))),
        ),
    ),
    # 6. Single Life Anthem — Desi Celebration (D Minor bounce, distinct jumping chorus, 136 BPM)
    "single_life_anthem": SongArrangement(
        song_id="single_life_anthem",
        backing_style="bhangra",
        bpm=136.0,
        language_prefix="hi",
        speak_rate=0.94,
        extra_sustain_sec=0.22,
        subphrases=(
            SubPhraseSpec(0, "नो गुड मॉर्निंग टेक्स्ट,", 0.14, _notes((67, 1.0), (65, 0.9), (64, 1.0), (62, 1.1))),
            SubPhraseSpec(0, "नो बेबी शोना का ड्रामा!", 0.34, _notes((65, 0.9), (67, 1.1), (65, 1.0), (62, 1.3))),
            SubPhraseSpec(1, "पूरा मीडियम पिज़्ज़ा अकेले खाने का,", 0.14, _notes((62, 0.9), (65, 1.0), (67, 1.1), (65, 1.0))),
            SubPhraseSpec(1, "अलग ही मज़ा है!", 0.34, _notes((64, 0.9), (67, 1.0), (65, 1.0), (62, 1.4))),
            SubPhraseSpec(2, "वैलेंटाइन पे सो जाओ,", 0.14, _notes((65, 1.0), (64, 0.9), (62, 1.0), (65, 1.1))),
            SubPhraseSpec(2, "पैसा बैंक में बचा रहता है,", 0.34, _notes((67, 1.0), (65, 0.9), (64, 1.0), (62, 1.3))),
            SubPhraseSpec(3, "सिंगल लाइफ ज़िंदाबाद,", 0.14, _notes((67, 1.0), (65, 0.9), (67, 1.1), (65, 1.0))),
            SubPhraseSpec(3, "अपना कार्टून मस्त रहता है!", 0.42, _notes((64, 0.9), (65, 1.0), (67, 1.0), (62, 1.4))),
        ),
    ),
    # 7. Chai Lover — Romantic Comedy (A Minor / C Major smooth groove, 122 BPM)
    "chai_lover": SongArrangement(
        song_id="chai_lover",
        backing_style="disco",
        bpm=122.0,
        language_prefix="hi",
        speak_rate=0.90,
        extra_sustain_sec=0.26,
        subphrases=(
            SubPhraseSpec(0, "बारिश की बूँदें और,", 0.15, _notes((64, 1.0), (65, 1.0), (67, 1.1), (65, 1.0))),
            SubPhraseSpec(0, "टपरी की गरम अदरक चाय!", 0.35, _notes((67, 1.0), (65, 0.9), (64, 1.0), (62, 1.4))),
            SubPhraseSpec(1, "एक घूँट पीते ही,", 0.15, _notes((62, 0.9), (64, 1.0), (67, 1.1), (65, 1.0))),
            SubPhraseSpec(1, "सारी दुनिया लगती है हाई!", 0.35, _notes((65, 0.9), (67, 1.1), (65, 0.9), (64, 1.3))),
            SubPhraseSpec(2, "बिस्कुट डुबो के गिर गया कप में,", 0.15, _notes((64, 0.9), (65, 1.0), (64, 1.0), (62, 1.1))),
            SubPhraseSpec(2, "हार्टब्रेक हो गया,", 0.35, _notes((65, 1.0), (64, 0.9), (62, 1.0), (62, 1.3))),
            SubPhraseSpec(3, "चम्मच लाओ जल्दी,", 0.15, _notes((62, 0.9), (67, 1.1), (65, 1.0), (64, 1.0))),
            SubPhraseSpec(3, "मेरा प्यार डूब रहा भैया!", 0.42, _notes((67, 0.9), (65, 1.0), (64, 1.0), (62, 1.4))),
        ),
    ),
    # 8. Assignment Pending — Kannada-Hindi Mix Rap-Song (D Minor bounce, 136 BPM)
    "assignment_pending": SongArrangement(
        song_id="assignment_pending",
        backing_style="bhangra",
        bpm=136.0,
        language_prefix="hi",
        speak_rate=0.95,
        extra_sustain_sec=0.20,
        subphrases=(
            SubPhraseSpec(0, "डेडलाइन आय्तु मच्चा,", 0.14, _notes((62, 0.9), (65, 1.0), (65, 1.0), (67, 1.1))),
            SubPhraseSpec(0, "फ़ाइल इन्नु एम्प्टी इदे!", 0.34, _notes((67, 0.9), (65, 0.9), (64, 1.0), (62, 1.3))),
            SubPhraseSpec(1, "दोस्त को बोला पी डी एफ भेज दे,", 0.14, _notes((62, 0.9), (65, 1.0), (67, 1.1), (64, 1.0))),
            SubPhraseSpec(1, "बस फ़ॉन्ट बदल दिया मैंने!", 0.34, _notes((67, 0.9), (65, 1.0), (62, 1.0), (64, 1.3))),
            SubPhraseSpec(2, "सर बोले ओरिजिनल लिखो,", 0.14, _notes((62, 0.9), (67, 1.1), (65, 1.0), (64, 1.0))),
            SubPhraseSpec(2, "यार कॉफ़ी डबल करो!", 0.34, _notes((64, 0.9), (65, 1.0), (67, 1.1), (65, 1.3))),
            SubPhraseSpec(3, "कंट्रोल सी, कंट्रोल वी ज़िंदाबाद,", 0.14, _notes((67, 1.0), (65, 0.9), (64, 1.0), (65, 1.1))),
            SubPhraseSpec(3, "सबमिशन डन गुरु!", 0.42, _notes((67, 1.0), (65, 0.9), (64, 1.0), (62, 1.4))),
        ),
    ),
    # 9. Wi-Fi Love — English Romantic Comedy (A Minor / C Major using English Mark voice ~142 Hz, 122 BPM)
    "wifi_love": SongArrangement(
        song_id="wifi_love",
        backing_style="disco",
        bpm=122.0,
        language_prefix="en",
        speak_rate=0.92,
        extra_sustain_sec=0.24,
        subphrases=(
            SubPhraseSpec(0, "When the router blinks green,", 0.15, _notes((60, 0.9), (64, 1.0), (65, 1.1), (62, 1.0))),
            SubPhraseSpec(0, "my cartoon heart starts to sing!", 0.35, _notes((64, 1.0), (65, 1.0), (64, 1.0), (60, 1.3))),
            SubPhraseSpec(1, "Buffering at ninety-nine percent,", 0.15, _notes((60, 0.9), (64, 1.0), (65, 1.1), (62, 1.0))),
            SubPhraseSpec(1, "is the cruelest kind of thing!", 0.35, _notes((65, 0.9), (64, 1.0), (62, 1.0), (60, 1.3))),
            SubPhraseSpec(2, "Oh Wi-Fi darling,", 0.15, _notes((60, 0.9), (64, 1.1), (65, 1.1), (64, 1.0))),
            SubPhraseSpec(2, "never disconnect at midnight again!", 0.35, _notes((65, 0.9), (64, 1.0), (62, 1.0), (60, 1.3))),
            SubPhraseSpec(3, "Five bars of pure romance,", 0.15, _notes((60, 0.9), (64, 1.0), (65, 1.1), (62, 1.0))),
            SubPhraseSpec(3, "we're streaming till the end!", 0.42, _notes((65, 0.9), (62, 1.0), (60, 1.0), (60, 1.4))),
        ),
    ),
}
