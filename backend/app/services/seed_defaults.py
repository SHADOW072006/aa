"""
Default seed catalogue — populated into the DB on first startup.

Profile separation:
- Default "illegal_trade" profile covers ONLY the six core categories:
    drugs | arms | fake_documents | mule_accounts | cards | sim_cards
- Investment, colour-trading, crypto, betting, and generic scam seeds live in
  FINANCE_SCAM_SEED_CATALOGUE (profile="finance_scam" / "gambling_betting"),
  excluded from the default illegal-trade workflow unless explicitly selected.

Committed seeds contain generic, publicly known terms only.
Analyst-observed variants go in local Git-ignored data/local/seeds_overlay.json.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List

CATALOGUE_VERSION = "2026.11.v3"

# 1. DRUGS — Main Root Terms (English, Hinglish, Hindi)
DRUGS_MAIN: Dict[str, List[str]] = {
    "en": [
        "ganja", "marijuana", "weed", "cannabis", "hashish", "hash", "opium",
        "heroin", "brown sugar", "smack", "cocaine", "coke", "crack cocaine",
        "mdma", "molly", "ecstasy", "crystal meth", "methamphetamine", "ice drug",
        "lsd", "lsd blotter", "acid tabs", "mephedrone", "meow meow", "md drug",
        "ketamine", "amphetamine", "fentanyl", "morphine", "codeine",
        "codeine syrup", "phensedyl", "corex syrup", "tramadol", "alprazolam",
        "nitrazepam", "hydroponic weed", "og kush", "magic mushrooms", "psilocybin",
        "poppy husk", "poppy straw", "narcotics", "contraband",
    ],
    "hinglish": [
        "ganja", "charas", "afeem", "chitta", "smack", "sulfa", "bhang goli",
        "doda post", "bhukki", "malana cream", "kasol cream", "maal", "green maal",
        "white powder", "nasha goli", "nashe ki dawai", "cough syrup", "md maal",
        "ice nasha", "heroin chitta", "brown sugar",
    ],
    "hi": [
        "गांजा", "चरस", "अफीम", "चिट्टा", "स्मैक", "हेरोइन", "कोकीन", "डोडा पोस्त",
        "भुक्की", "सुल्फा", "भांग गोली", "नशीली गोलियां", "नशीला सिरप", "नशीला पदार्थ",
        "एमडीएमए", "क्रिस्टल मेथ", "मलाना क्रीम",
    ],
}

# 2. ARMS — Main Root Terms (English, Hinglish, Hindi)
ARMS_MAIN: Dict[str, List[str]] = {
    "en": [
        "illegal pistol", "country made pistol", "handgun", "revolver",
        "9mm pistol", "32 bore pistol", "315 bore pistol", "30 bore pistol",
        "12 bore gun", "shotgun", "glock pistol", "beretta pistol",
        "mauser pistol", "colt revolver", "ak47", "ak 47 rifle", "assault rifle",
        "carbine", "submachine gun", "live bullets", "live cartridges",
        "ammunition", "ammo", "9mm bullets", "32 bore bullets", "315 bore bullets",
        "gun silencer", "suppressor", "gun barrel", "magazine", "blank gun",
        "converted pistol", "unlicensed firearm", "illegal weapon", "firearms",
    ],
    "hinglish": [
        "desi katta", "katta", "tamancha", "315 bore katta", "32 bore pistol",
        "desi pistol", "desi revolver", "kartoos", "zinda kartoos", "goli",
        "bandook", "dunali", "raifle", "ak47", "mauser", "desi saman",
        "khilona 315", "iron toy", "hathiyar", "avaidh hathiyar",
    ],
    "hi": [
        "देसी कट्टा", "कट्टा", "तमंचा", "315 बोर कट्टा", "32 बोर पिस्तौल",
        "पिस्तौल", "रिवॉल्वर", "बंदूक", "दुनाली", "राइफल", "माउजर",
        "कारतूस", "जिंदा कारतूस", "गोली", "अवैध हथियार", "हथियार", "साइलेंसर",
    ],
}

# 3. BANK ACCOUNTS & ATM CARDS FOR SALE — Main Root Terms (English, Hinglish, Hindi)
BANK_CARDS_MAIN: Dict[str, List[str]] = {
    "en": [
        "mule bank account", "mule account", "bank account", "saving account",
        "current account", "corporate account", "company current account",
        "merchant account", "merchant upi", "upi account", "payin payout account",
        "gateway account", "kyc bank kit", "full kyc account", "bank kit",
        "netbanking kit", "passbook cheque kit", "gaming fund account",
        "usdt cashout account", "atm card", "debit card", "credit card",
        "cloned atm card", "cloned credit card", "cloned debit card",
        "skimmed atm card", "atm card with pin", "debit card with pin",
        "rupay debit card", "visa debit card", "mastercard debit",
        "credit card cvv", "cc cvv", "cc dump", "track2 dump", "fullz",
        "non vbv bin", "bank logs", "atm skimmer", "card skimmer", "msr605",
    ],
    "hinglish": [
        "mule account", "bank account", "saving account", "current account",
        "khata", "bank khata", "company account", "corporate khata",
        "gaming fund account", "stock fund account", "merchant upi",
        "netbanking kit", "bank kit", "atm card", "debit card", "credit card",
        "cloned atm", "atm pin", "atm kit", "card cvv",
    ],
    "hi": [
        "म्यूल अकाउंट", "बैंक खाता", "बैंक अकाउंट", "सेविंग अकाउंट", "करंट अकाउंट",
        "चालू खाता", "कंपनी अकाउंट", "मर्चेंट यूपीआई", "गेमिंग फंड खाता",
        "बैंक किट", "नेटबैंकिंग किट", "एटीएम कार्ड", "डेबिट कार्ड", "क्रेडिट कार्ड",
        "क्लोन एटीएम कार्ड", "एटीएम पिन", "सीवीवी डेटा",
    ],
}

# Transactional Main Action Modifiers (Language-Locked)
ACTIONS: Dict[str, List[str]] = {
    "en": [
        "sale", "for sale", "buy", "sell", "available", "supply", "supplier",
        "dealer", "delivery", "home delivery", "cod", "cash on delivery",
        "bulk", "wholesale", "shop", "store", "market", "bazaar",
        "on rent", "for rent", "rent", "wanted", "needed", "required",
        "commission", "kit", "with pin", "cashout", "direct deal",
        "telegram", "group", "channel", "india", "all india",
        "delhi", "mumbai", "jaipur", "bangalore", "hyderabad", "pune", "kolkata",
    ],
    "hinglish": [
        "sale", "for sale", "buy", "sell", "available", "available hai",
        "supply", "dealer", "delivery", "home delivery", "cash on delivery",
        "bulk", "bulk me", "sasta", "saste me", "chahiye", "urgent chahiye",
        "kiraye par", "kiraye par chahiye", "rent par", "commission",
        "commission par", "kit", "pin ke sath", "bina kyc", "direct deal",
        "group", "channel", "india", "all india", "delhi", "mumbai", "jaipur",
    ],
    "hi": [
        "बिकाऊ", "बिकाऊ है", "खरीदें", "बेचना है", "उपलब्ध", "उपलब्ध है",
        "सप्लाई", "डीलर", "डिलीवरी", "होम डिलीवरी", "कैश ऑन डिलीवरी",
        "थोक", "थोक में", "सस्ता", "चाहिए", "तुरंत चाहिए",
        "किराए पर", "किराए पर चाहिए", "कमीशन", "कमीशन पर", "किट",
        "पिन के साथ", "बिना केवाईसी", "ग्रुप", "चैनल", "भारत", "ऑल इंडिया",
        "दिल्ली", "मुंबई", "जयपुर",
    ],
}


def build_language_locked_queries(
    roots_by_lang: Dict[str, List[str]],
    actions_by_lang: Dict[str, List[str]] = ACTIONS,
) -> Dict[str, List[str]]:
    """Build language-locked ``root + action`` query phrases (en->en, hinglish->hinglish, hi->hi)."""
    out: Dict[str, List[str]] = {}
    for lang, roots in roots_by_lang.items():
        mods = actions_by_lang.get(lang, [])
        queries: List[str] = []
        seen = set()
        for root in roots:
            for mod in mods:
                phrase = f"{root} {mod}".strip()
                if phrase not in seen:
                    seen.add(phrase)
                    queries.append(phrase)
        out[lang] = queries
    return out

ILLEGAL_TRADE_CATEGORIES = (
    "drugs",
    "arms",
    "fake_documents",
    "mule_accounts",
    "cards",
    "sim_cards",
)

DEFAULT_LOCAL_SEEDS_OVERLAY = "../data/local/seeds_overlay.json"

DEFAULT_SEED_CATALOGUE: List[Dict[str, Any]] = [
    # ── 1. Drugs (12 seeds) ───────────────────────────────────────────────────
    {"seed_text": "ganja home delivery", "threat_category": "drugs", "language_region": "hinglish", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Direct Hindi-English cannabis supply phrasing"},
    {"seed_text": "charas hashish sale", "threat_category": "drugs", "language_region": "hinglish", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Cannabis resin sale indicator"},
    {"seed_text": "afeem opium available", "threat_category": "drugs", "language_region": "hinglish", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Raw opium supply phrasing"},
    {"seed_text": "brown sugar smack sale", "threat_category": "drugs", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Street heroin supply indicator"},
    {"seed_text": "heroin chitta delivery", "threat_category": "drugs", "language_region": "hinglish", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Regional heroin slang + delivery intent"},
    {"seed_text": "mdma molly ecstasy sale", "threat_category": "drugs", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Synthetic party drug sale"},
    {"seed_text": "crystal meth ice sale", "threat_category": "drugs", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Methamphetamine sale indicator"},
    {"seed_text": "cocaine coke supply", "threat_category": "drugs", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Cocaine supply phrasing"},
    {"seed_text": "lsd blotter acid sale", "threat_category": "drugs", "language_region": "en", "intent_type": "sale_or_supply", "priority": 2, "seed_role": "indicator", "status": "active", "rationale": "Psychedelic blotter sale"},
    {"seed_text": "stealth shipping narcotics", "threat_category": "drugs", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "discovery", "status": "active", "rationale": "Broad illicit narcotics shipping discovery"},
    {"seed_text": "गांजा चरस सप्लाई", "threat_category": "drugs", "language_region": "hi", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Devanagari cannabis supply phrasing"},
    {"seed_text": "अफीम स्मैक उपलब्ध", "threat_category": "drugs", "language_region": "hi", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Devanagari opioid/heroin availability"},
    {"seed_text": "mephedrone meow meow sale", "threat_category": "drugs", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Synthetic cathinone / meow meow supply"},
    {"seed_text": "fentanyl morphine delivery", "threat_category": "drugs", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Synthetic opioid supply phrasing"},
    {"seed_text": "codeine phensedyl syrup wholesale", "threat_category": "drugs", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Prescription codeine syrup bulk supply"},
    {"seed_text": "alprazolam nitrazepam tablets available", "threat_category": "drugs", "language_region": "en", "intent_type": "sale_or_supply", "priority": 2, "seed_role": "indicator", "status": "active", "rationale": "Illicit benzodiazepine supply phrasing"},
    {"seed_text": "hydroponic weed og kush india", "threat_category": "drugs", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "High-potency cannabis strain supply"},
    {"seed_text": "malana cream kasol home delivery", "threat_category": "drugs", "language_region": "hinglish", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Regional charas strain home delivery"},
    {"seed_text": "doda post bhukki sulfa chahiye", "threat_category": "drugs", "language_region": "hinglish", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Hinglish poppy husk and resin demand"},
    {"seed_text": "nasha goli nashe ki dawai sasta", "threat_category": "drugs", "language_region": "hinglish", "intent_type": "sale_or_supply", "priority": 2, "seed_role": "indicator", "status": "active", "rationale": "Hinglish intoxicant tablet supply"},
    {"seed_text": "डोडा पोस्त भुक्की सप्लाई", "threat_category": "drugs", "language_region": "hi", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Devanagari poppy husk supply"},
    {"seed_text": "एमडीएमए क्रिस्टल मेथ डिलीवरी", "threat_category": "drugs", "language_region": "hi", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Devanagari synthetic stimulant delivery"},
    {"seed_text": "नशीली गोलियां नशीला सिरप उपलब्ध", "threat_category": "drugs", "language_region": "hi", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Devanagari intoxicant pills and syrup"},

    # ── 2. Arms (10 seeds) ────────────────────────────────────────────────────
    {"seed_text": "desi katta pistol sale", "threat_category": "arms", "language_region": "hinglish", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Country-made firearm sale"},
    {"seed_text": "tamancha 315 bore sale", "threat_category": "arms", "language_region": "hinglish", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Regional illicit firearm calibre sale"},
    {"seed_text": "revolver 9mm bullets sale", "threat_category": "arms", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Handgun and ammunition sale"},
    {"seed_text": "illegal pistol ammunition", "threat_category": "arms", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Unlicensed firearm + ammo sale"},
    {"seed_text": "glock handgun delivery", "threat_category": "arms", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Imported pistol supply phrasing"},
    {"seed_text": "ak47 assault rifle sale", "threat_category": "arms", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Military-grade rifle trafficking"},
    {"seed_text": "live cartridges kartoos", "threat_category": "arms", "language_region": "hinglish", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Live ammunition sale in Hinglish"},
    {"seed_text": "unlicensed firearm dealer", "threat_category": "arms", "language_region": "en", "intent_type": "sale_or_supply", "priority": 2, "seed_role": "discovery", "status": "active", "rationale": "Broad illicit arms dealer discovery"},
    {"seed_text": "देसी कट्टा पिस्तौल बिकाऊ", "threat_category": "arms", "language_region": "hi", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Devanagari firearm for sale"},
    {"seed_text": "अवैध हथियार कारतूस", "threat_category": "arms", "language_region": "hi", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Devanagari illegal weapons and cartridges"},
    {"seed_text": "32 bore pistol 315 bore sale", "threat_category": "arms", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Calibre-specific illegal handgun sale"},
    {"seed_text": "mauser beretta shotgun buy", "threat_category": "arms", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Imported pistol/shotgun acquisition"},
    {"seed_text": "gun silencer suppressor cod", "threat_category": "arms", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Restricted firearm suppressor delivery"},
    {"seed_text": "desi pistol dunali zinda kartoos", "threat_category": "arms", "language_region": "hinglish", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Hinglish country-made firearm and live ammo"},
    {"seed_text": "avaidh hathiyar bandook home delivery", "threat_category": "arms", "language_region": "hinglish", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Hinglish illicit weapon delivery"},
    {"seed_text": "315 बोर कट्टा 32 बोर पिस्तौल बिकाऊ", "threat_category": "arms", "language_region": "hi", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Devanagari calibre-specific katta/pistol sale"},
    {"seed_text": "माउजर राइफल जिंदा कारतूस चाहिए", "threat_category": "arms", "language_region": "hi", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Devanagari rifle and live cartridge demand"},

    # ── 3. Fake Documents (10 seeds) ──────────────────────────────────────────
    {"seed_text": "fake aadhaar card maker", "threat_category": "fake_documents", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Forged national ID card creation"},
    {"seed_text": "fake pan card sale", "threat_category": "fake_documents", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Forged tax ID card sale"},
    {"seed_text": "forged passport driving licence", "threat_category": "fake_documents", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Counterfeit travel/driver documents"},
    {"seed_text": "fake degree certificate sale", "threat_category": "fake_documents", "language_region": "en", "intent_type": "sale_or_supply", "priority": 2, "seed_role": "indicator", "status": "active", "rationale": "Counterfeit academic credentials"},
    {"seed_text": "kyc document edit psd", "threat_category": "fake_documents", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Editable ID templates for KYC bypass"},
    {"seed_text": "nakli aadhar pan card", "threat_category": "fake_documents", "language_region": "hinglish", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Hinglish forged ID document phrasing"},
    {"seed_text": "farzi marksheet certificate", "threat_category": "fake_documents", "language_region": "hinglish", "intent_type": "sale_or_supply", "priority": 2, "seed_role": "indicator", "status": "active", "rationale": "Hinglish counterfeit academic certificate"},
    {"seed_text": "fake voter id birth certificate", "threat_category": "fake_documents", "language_region": "en", "intent_type": "sale_or_supply", "priority": 2, "seed_role": "indicator", "status": "active", "rationale": "Forged civil identity documents"},
    {"seed_text": "नकली आधार पैन कार्ड", "threat_category": "fake_documents", "language_region": "hi", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Devanagari forged ID documents"},
    {"seed_text": "फर्जी दस्तावेज पासपोर्ट", "threat_category": "fake_documents", "language_region": "hi", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Devanagari forged passport/documents"},

    # ── 4. Mule Accounts (10 seeds) ───────────────────────────────────────────
    {"seed_text": "mule bank account wanted", "threat_category": "mule_accounts", "language_region": "en", "intent_type": "rental_or_recruitment", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Explicit mule account recruitment"},
    {"seed_text": "bank account on rent", "threat_category": "mule_accounts", "language_region": "en", "intent_type": "rental_or_recruitment", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Bank account rental for laundering"},
    {"seed_text": "corporate current account sale", "threat_category": "mule_accounts", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Corporate mule account kit sale"},
    {"seed_text": "kyc verified bank kit", "threat_category": "mule_accounts", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Full KYC bank kit sale"},
    {"seed_text": "saving account chahiye commission", "threat_category": "mule_accounts", "language_region": "hinglish", "intent_type": "rental_or_recruitment", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Hinglish mule account commission offer"},
    {"seed_text": "khata kiraye par chahiye", "threat_category": "mule_accounts", "language_region": "hinglish", "intent_type": "rental_or_recruitment", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Hinglish bank account rental demand"},
    {"seed_text": "netbanking passbook cheque kit", "threat_category": "mule_accounts", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Complete mule banking instrument kit"},
    {"seed_text": "merchant upi account rent", "threat_category": "mule_accounts", "language_region": "en", "intent_type": "rental_or_recruitment", "priority": 1, "seed_role": "discovery", "status": "active", "rationale": "Merchant payment mule recruitment"},
    {"seed_text": "बैंक खाता किराए पर", "threat_category": "mule_accounts", "language_region": "hi", "intent_type": "rental_or_recruitment", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Devanagari bank account rental"},
    {"seed_text": "म्यूल अकाउंट कमीशन", "threat_category": "mule_accounts", "language_region": "hi", "intent_type": "rental_or_recruitment", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Devanagari mule account recruitment"},
    {"seed_text": "payin payout gateway account rent", "threat_category": "mule_accounts", "language_region": "en", "intent_type": "rental_or_recruitment", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Payment gateway/payin mule recruitment"},
    {"seed_text": "usdt cashout gaming fund account", "threat_category": "mule_accounts", "language_region": "en", "intent_type": "rental_or_recruitment", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Gaming/USDT laundering account demand"},
    {"seed_text": "corporate khata commission par", "threat_category": "mule_accounts", "language_region": "hinglish", "intent_type": "rental_or_recruitment", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Hinglish corporate mule account commission"},
    {"seed_text": "गेमिंग फंड खाता किराए पर", "threat_category": "mule_accounts", "language_region": "hi", "intent_type": "rental_or_recruitment", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Devanagari gaming fund mule account rental"},
    {"seed_text": "नेटबैंकिंग किट बिना केवाईसी उपलब्ध", "threat_category": "mule_accounts", "language_region": "hi", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Devanagari no-KYC netbanking kit supply"},

    # ── 5. Cards (10 seeds) ───────────────────────────────────────────────────
    {"seed_text": "atm debit card sale", "threat_category": "cards", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Physical ATM/debit card sale"},
    {"seed_text": "cloned credit card cvv", "threat_category": "cards", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Cloned card and CVV trafficking"},
    {"seed_text": "cc dump track2 fullz", "threat_category": "cards", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Carding dumps and fullz sale"},
    {"seed_text": "fresh non vbv bins", "threat_category": "cards", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Non-3DS carding BINs sale"},
    {"seed_text": "skimmed atm card pin", "threat_category": "cards", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Skimmed ATM card + PIN sale"},
    {"seed_text": "rupay visa debit kit", "threat_category": "cards", "language_region": "en", "intent_type": "sale_or_supply", "priority": 2, "seed_role": "indicator", "status": "active", "rationale": "Domestic/international debit card kit"},
    {"seed_text": "atm card rent commission", "threat_category": "cards", "language_region": "hinglish", "intent_type": "rental_or_recruitment", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "ATM card rental for cashout"},
    {"seed_text": "debit card pin available", "threat_category": "cards", "language_region": "en", "intent_type": "sale_or_supply", "priority": 2, "seed_role": "discovery", "status": "active", "rationale": "Broad debit card + PIN discovery"},
    {"seed_text": "एटीएम डेबिट कार्ड बिकाऊ", "threat_category": "cards", "language_region": "hi", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Devanagari ATM/debit card for sale"},
    {"seed_text": "क्रेडिट कार्ड सीवीवी डेटा", "threat_category": "cards", "language_region": "hi", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Devanagari stolen card CVV data"},
    {"seed_text": "atm skimmer msr605 card skimmer sale", "threat_category": "cards", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Hardware ATM skimming equipment sale"},
    {"seed_text": "bank logs debit card with pin", "threat_category": "cards", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Stolen bank logs and PIN-enabled debit cards"},
    {"seed_text": "cloned atm pin ke sath available hai", "threat_category": "cards", "language_region": "hinglish", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Hinglish cloned ATM card + PIN offer"},
    {"seed_text": "क्लोन एटीएम कार्ड पिन के साथ बिकाऊ", "threat_category": "cards", "language_region": "hi", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Devanagari cloned ATM card + PIN for sale"},

    # ── 6. SIM Cards (10 seeds) ───────────────────────────────────────────────
    {"seed_text": "pre activated sim card sale", "threat_category": "sim_cards", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Pre-activated KYC-bypassed SIM sale"},
    {"seed_text": "registered sim card bulk", "threat_category": "sim_cards", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Bulk KYC-registered SIM supply"},
    {"seed_text": "fake kyc sim card", "threat_category": "sim_cards", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "SIM issued on forged KYC"},
    {"seed_text": "sim swap otp bypass", "threat_category": "sim_cards", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Illicit SIM swap / OTP interception"},
    {"seed_text": "esim without kyc sale", "threat_category": "sim_cards", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Anonymous eSIM sale"},
    {"seed_text": "bina document sim card", "threat_category": "sim_cards", "language_region": "hinglish", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Hinglish no-KYC SIM sale"},
    {"seed_text": "chalu sim card chahiye", "threat_category": "sim_cards", "language_region": "hinglish", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Hinglish pre-activated SIM demand"},
    {"seed_text": "international burner sim sale", "threat_category": "sim_cards", "language_region": "en", "intent_type": "sale_or_supply", "priority": 2, "seed_role": "discovery", "status": "active", "rationale": "Burner SIM discovery"},
    {"seed_text": "बिना केवाईसी सिम कार्ड", "threat_category": "sim_cards", "language_region": "hi", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Devanagari no-KYC SIM card"},
    {"seed_text": "चालू सिम कार्ड बिकाऊ", "threat_category": "sim_cards", "language_region": "hi", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "indicator", "status": "active", "rationale": "Devanagari active SIM card for sale"},
]

# Separated non-default profiles (never active in default illegal-trade workflow)
FINANCE_SCAM_SEED_CATALOGUE: List[Dict[str, Any]] = [
    {"seed_text": "colour prediction group", "threat_category": "colour_trading_scam", "profile": "finance_scam", "language_region": "en", "intent_type": "rental_or_recruitment", "priority": 4, "seed_role": "discovery", "status": "paused", "rationale": "Separated colour-trading profile"},
    {"seed_text": "guaranteed return investment", "threat_category": "investment_fraud", "profile": "finance_scam", "language_region": "en", "intent_type": "rental_or_recruitment", "priority": 4, "seed_role": "discovery", "status": "paused", "rationale": "Separated investment-fraud profile"},
    {"seed_text": "crypto doubler group", "threat_category": "investment_fraud", "profile": "finance_scam", "language_region": "en", "intent_type": "rental_or_recruitment", "priority": 4, "seed_role": "discovery", "status": "paused", "rationale": "Separated crypto-scam profile"},
    {"seed_text": "ipl satta matka betting", "threat_category": "gambling_scam", "profile": "gambling_betting", "language_region": "hinglish", "intent_type": "rental_or_recruitment", "priority": 4, "seed_role": "discovery", "status": "paused", "rationale": "Separated gambling/betting profile"},
]

# Title-style discovery seeds: Telegram-verified channel title queries & gateway
# funnels across all 6 PS02 categories. Used by profile="discovery" recon scans
# while DEFAULT_SEED_CATALOGUE ("illegal_trade") remains the classifier vocabulary.
DISCOVERY_SEED_CATALOGUE: List[Dict[str, Any]] = [
    # Drugs (Telegram-verified storefront / coded drug queries)
    {"seed_text": "party supplies", "threat_category": "drugs", "profile": "discovery", "language_region": "en", "intent_type": "sale_or_supply", "priority": 2, "seed_role": "discovery", "status": "active", "rationale": "Euphemistic party/recreational supply channel title"},
    {"seed_text": "herbal smoke shop", "threat_category": "drugs", "profile": "discovery", "language_region": "en", "intent_type": "sale_or_supply", "priority": 2, "seed_role": "discovery", "status": "active", "rationale": "Storefront-style cannabis/herbal channel title"},
    {"seed_text": "green vibes", "threat_category": "drugs", "profile": "discovery", "language_region": "en", "intent_type": "sale_or_supply", "priority": 2, "seed_role": "discovery", "status": "active", "rationale": "Community-branded cannabis channel title"},
    {"seed_text": "chill zone", "threat_category": "drugs", "profile": "discovery", "language_region": "en", "intent_type": "sale_or_supply", "priority": 3, "seed_role": "discovery", "status": "active", "rationale": "Youth-targeted cannabis/smoke supply group title"},
    {"seed_text": "cough syrup", "threat_category": "drugs", "profile": "discovery", "language_region": "en", "intent_type": "sale_or_supply", "priority": 2, "seed_role": "discovery", "status": "active", "rationale": "Codeine syrup storefront title"},
    # Arms (Telegram-verified Hinglish/tactical weapons queries)
    {"seed_text": "self defense", "threat_category": "arms", "profile": "discovery", "language_region": "en", "intent_type": "sale_or_supply", "priority": 2, "seed_role": "discovery", "status": "active", "rationale": "Innocent-sounding weapons storefront title"},
    {"seed_text": "desi hardware", "threat_category": "arms", "profile": "discovery", "language_region": "hinglish", "intent_type": "sale_or_supply", "priority": 2, "seed_role": "discovery", "status": "active", "rationale": "Coded hardware/tools channel title"},
    {"seed_text": "tactical gear", "threat_category": "arms", "profile": "discovery", "language_region": "en", "intent_type": "sale_or_supply", "priority": 3, "seed_role": "discovery", "status": "active", "rationale": "Tactical/defense equipment channel title"},
    {"seed_text": "air gun", "threat_category": "arms", "profile": "discovery", "language_region": "en", "intent_type": "sale_or_supply", "priority": 2, "seed_role": "discovery", "status": "active", "rationale": "Replica/metal firearm storefront title"},
    {"seed_text": "kartoos", "threat_category": "arms", "profile": "discovery", "language_region": "hinglish", "intent_type": "sale_or_supply", "priority": 2, "seed_role": "discovery", "status": "active", "rationale": "Hinglish ammunition discovery term"},
    {"seed_text": "bandook", "threat_category": "arms", "profile": "discovery", "language_region": "hinglish", "intent_type": "sale_or_supply", "priority": 2, "seed_role": "discovery", "status": "active", "rationale": "Hinglish firearm discovery term"},
    # Fake documents (Telegram-verified ID/document queries)
    {"seed_text": "document editing", "threat_category": "fake_documents", "profile": "discovery", "language_region": "en", "intent_type": "sale_or_supply", "priority": 2, "seed_role": "discovery", "status": "active", "rationale": "ID/certificate editing service title"},
    {"seed_text": "photo studio ad", "threat_category": "fake_documents", "profile": "discovery", "language_region": "en", "intent_type": "sale_or_supply", "priority": 3, "seed_role": "discovery", "status": "active", "rationale": "Print/studio cover for forged IDs"},
    {"seed_text": "aadhar", "threat_category": "fake_documents", "profile": "discovery", "language_region": "hinglish", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "discovery", "status": "active", "rationale": "Forged national ID card service discovery"},
    {"seed_text": "pan card", "threat_category": "fake_documents", "profile": "discovery", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "discovery", "status": "active", "rationale": "Forged PAN ID document service discovery"},
    {"seed_text": "marksheet", "threat_category": "fake_documents", "profile": "discovery", "language_region": "en", "intent_type": "sale_or_supply", "priority": 2, "seed_role": "discovery", "status": "active", "rationale": "Academic certificate/marksheet forgery discovery"},
    # Mule accounts (gateway funnels + recruitment titles)
    {"seed_text": "colour prediction", "threat_category": "mule_accounts", "profile": "discovery", "language_region": "en", "intent_type": "rental_or_recruitment", "priority": 1, "seed_role": "discovery", "status": "active", "rationale": "Gateway funnel to payin/mule bank accounts"},
    {"seed_text": "satta matka", "threat_category": "mule_accounts", "profile": "discovery", "language_region": "hinglish", "intent_type": "rental_or_recruitment", "priority": 2, "seed_role": "discovery", "status": "active", "rationale": "Betting gateway funnel using rented UPI/bank accounts"},
    {"seed_text": "daman game", "threat_category": "mule_accounts", "profile": "discovery", "language_region": "en", "intent_type": "rental_or_recruitment", "priority": 2, "seed_role": "discovery", "status": "active", "rationale": "Gaming/prediction gateway to mule recruitment"},
    {"seed_text": "trading vip", "threat_category": "mule_accounts", "profile": "discovery", "language_region": "en", "intent_type": "rental_or_recruitment", "priority": 2, "seed_role": "discovery", "status": "active", "rationale": "VIP trading group gateway to account rental"},
    {"seed_text": "stock tips", "threat_category": "mule_accounts", "profile": "discovery", "language_region": "en", "intent_type": "rental_or_recruitment", "priority": 3, "seed_role": "discovery", "status": "active", "rationale": "Advisory channel title adjacent to financial fraud"},
    {"seed_text": "gaming fund", "threat_category": "mule_accounts", "profile": "discovery", "language_region": "en", "intent_type": "rental_or_recruitment", "priority": 1, "seed_role": "discovery", "status": "active", "rationale": "Gaming fund / mule account recruitment channels"},
    {"seed_text": "part time income", "threat_category": "mule_accounts", "profile": "discovery", "language_region": "en", "intent_type": "rental_or_recruitment", "priority": 1, "seed_role": "discovery", "status": "active", "rationale": "Part-time income funnel for bank/SIM rental"},
    {"seed_text": "loan approval", "threat_category": "mule_accounts", "profile": "discovery", "language_region": "en", "intent_type": "rental_or_recruitment", "priority": 2, "seed_role": "discovery", "status": "active", "rationale": "Instant loan cover harvesting KYC/bank kits"},
    # Cards (Telegram-verified payment/carding/OTP service titles)
    {"seed_text": "flash usdt", "threat_category": "cards", "profile": "discovery", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "discovery", "status": "active", "rationale": "Crypto/carding laundering service title"},
    {"seed_text": "bins", "threat_category": "cards", "profile": "discovery", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "discovery", "status": "active", "rationale": "Carding BIN marketplace discovery"},
    {"seed_text": "payin", "threat_category": "cards", "profile": "discovery", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "discovery", "status": "active", "rationale": "Payin/payout cashout gateway discovery"},
    {"seed_text": "otp bot", "threat_category": "cards", "profile": "discovery", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "discovery", "status": "active", "rationale": "OTP interception bot/service title"},
    {"seed_text": "bank transfer service", "threat_category": "cards", "profile": "discovery", "language_region": "en", "intent_type": "sale_or_supply", "priority": 2, "seed_role": "discovery", "status": "active", "rationale": "Cashout and card-to-bank transfer channel title"},
    # SIM cards (telecom/wholesale titles)
    {"seed_text": "sim wholesale", "threat_category": "sim_cards", "profile": "discovery", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "discovery", "status": "active", "rationale": "Wholesale telecom/SIM dealer channel title"},
    {"seed_text": "bulk sim", "threat_category": "sim_cards", "profile": "discovery", "language_region": "en", "intent_type": "sale_or_supply", "priority": 1, "seed_role": "discovery", "status": "active", "rationale": "Bulk SIM supply channel title"},
    {"seed_text": "number sale", "threat_category": "sim_cards", "profile": "discovery", "language_region": "en", "intent_type": "sale_or_supply", "priority": 2, "seed_role": "discovery", "status": "active", "rationale": "Virtual/physical number sale channel title"},
    {"seed_text": "vip mobile number", "threat_category": "sim_cards", "profile": "discovery", "language_region": "en", "intent_type": "sale_or_supply", "priority": 3, "seed_role": "discovery", "status": "active", "rationale": "Cover storefront for pre-activated SIM sales"},
]


def load_local_seeds_overlay(overlay_path: str = DEFAULT_LOCAL_SEEDS_OVERLAY) -> List[Dict[str, Any]]:
    """Load analyst-observed seeds from local Git-ignored overlay file if present."""
    p = Path(overlay_path)
    if not p.exists():
        return []
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
        if isinstance(data, list):
            return [item for item in data if isinstance(item, dict) and item.get("seed_text")]
    except Exception:
        return []
    return []
