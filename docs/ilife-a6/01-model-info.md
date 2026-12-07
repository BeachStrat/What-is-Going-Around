# ILIFE A6 robot vacuum: research report

**Limits on what was checked.** During this research, only github.com and raw.githubusercontent.com could be fetched. Every other host failed DNS resolution, including fccid.io, fcc.report, ifixit.com, ixbt.com, smartrobotreviews.com and electric.garden. So most facts below come from search-result snippets, not from reading the pages. Anything quoted from GitHub was read in full.

---

## 1. Identity, release, variants and siblings

**Confirmed (from sources):**
- **Released early 2017**, listed as "5 February 2017". Marketed with a "Gen 2 CyclonePower System" and a "BladeAway" rubber-blade main brush. Sources: https://en.techreviewer.de/ilife-a6/ , https://uk.alphachooser.com/vacuums--ilife_a6--vacuum-specs-and-profile
- **Other names:**
  - "iLife Beetles A6" / "Beetless A6" in Europe: https://galaxus.nl/en/s2/product/ilife-beetless-a6-suction-robot-robot-hoover-accessories-10261018
  - "iLife 1000Pa Robot Vacuum".
  - Amazon model/part number **ILIFEA601**: https://manuals.plus/asin/B01NBVY14Q
  - **X623** in China, according to a Russian wiki snippet (https://cyclowiki.org/wiki/ILife_A6). Not verified.
- **Price at launch:** about $229.99 (https://the-gadgeteer.com/2017/09/08/ilife-a6-smart-robotic-vacuum-cleaner-review/).
- **Navigation is random/bounce, like the A4 and A4s.** Reviews do not describe a gyro: https://www.bestcordlessvacuumguide.com/ilife-a6-review/ , https://www.bestcordlessvacuumguide.com/ilife-a4s-vs-a6
- **The A8** is described as "an A6 with predictable navigation", using a "PanoView" camera and a zigzag pattern: https://www.bestcordlessvacuumguide.com/ilife-a8-review/
- **Parts shared with other models:**
  - Main-brush motor holder sold for A6/A8/X620/X623: https://www.aliexpress.com/i/3256801144874482.html
  - Brush cover for A6/A8/X620/X623: https://www.fruugo.us/robot-vacuum-brush-cover-for-ilife-a6-a8-x620-x623-quick-release-main-roller-replacement/p-451969301
  - Front caster for V5s Pro/V3s Pro/A4S/A4/A40/A6/X620/X432/T4 (listing seen in search results).
  - Battery M26-4S1P for A4/A4s/V7/A6/V7s Plus: https://www.batterymall.com/products/m26-4s1p-battery-for-ilife-a4-a4s-v7-a6-v7s-plus-robot-vacuum-cleaner
- **X620** is described as similar to the A6 but more advanced: https://robotobzor.ru/obzory/ilife-x620.html

**Inference (not confirmed):**
- The A4, A4s, A6 and X620/X623 are probably one family of random-navigation, no-Wi-Fi robots. The A8 probably reuses the A6 body with a camera board added.
- The V-series (V3s, V5s, V5s Pro) and V7/V7s are a separate body family.
- A7, A9 and later models (gyro/camera, Wi-Fi app) are likely newer platforms.
- No "A6 Pro" was found.

## 2. Specs

Some sources disagree.

| Item | Value | Source |
|---|---|---|
| Suction | 1000 Pa, same rating as the A4 | alphachooser (above); https://www.makeuseof.com/tag/ilife-a6-review/ |
| Battery | Li-ion 2600 mAh. ixbt says 14.8 V, 38.5 Wh; replacement packs say 14.4 V, 4S1P 18650, part numbers M26-4S1P / PX-B020 | https://www.ixbt.com/home/ilife-a6-review.html (snippet); https://xain-usa-marketplace.com/products/ilife-px-b020-14-4v-2600mah-battery ; https://www.amazon.com/CZLLIVLI-2600mah-Rechargeable-Lithium-M26-4S1P/dp/B0FDX97KWC |
| Runtime / charge time | Up to 160 min / about 300 min | https://robotobzor.ru/obzory/ilife-a6.html ; makeuseof |
| Dustbin | 0.3 L, magnetic latch | alphachooser; makeuseof |
| Size / weight | About 30.5 cm diameter, 7.1–8 cm tall, 2.50–2.55 kg | Gadgeteer; galaxus; ixbt |
| Filters | Two HEPA filters in the box | https://www.naijatechguide.com/ilife-a6-robot-vacuum-cleaner-specs-price.html |
| Box contents | Robot, dock, adapter, IR remote (2×AAA), virtual wall "invisible wall" (2×AA), side brushes | naijatechguide; https://www.newegg.com/black-ilife-a6-robot-vacuum-cleaner/p/0UH-001R-00007 |
| Sensors | Bumper, cliff "drop avoidance" IR (count not found), dual-mode virtual wall | naijatechguide; Newegg |
| Drive | Two drive wheels plus a swivel caster | ixbt (snippet) |
| Mopping / Wi-Fi / app | No mopping. No Wi-Fi or app found; control is IR remote plus a button | bestcordlessvacuumguide A6 review |

**Inference:** 14.4 V and 14.8 V are two labels for the same 4S Li-ion pack. The wheel encoders and IR sensors probably resemble the V3s, which has encoder boards on its wheel motors.

## 3. IR remote protocol

**Confirmed, from GitHub code read in full:** ILIFE remotes use **NEC 32-bit, address 0xAA02** (sent as 0x02AA....). Codes for the **iLife A4** (https://raw.githubusercontent.com/ostpol/VacIR/master/VacIR.ino, IRremoteESP8266 `sendNEC(code,32)`):

| Button | Code |
|---|---|
| Start/Stop | 0x02AA22DD |
| Home/dock | 0x02AA8877 |
| Left | 0x02AA33CC |
| Forward | 0x02AA55AA |
| Right | 0x02AA44BB |
| MAX | 0x02AA6699 |
| Spot (circle) | 0x02AA7788 |
| Edge | 0x02AA9966 |

The same Home code is used for the **V5RS Pro**: https://raw.githubusercontent.com/LeoRauschenberger/iLife-robot-start-stop/master/vacuum_return_home.ino

**Inference:** The A6 very likely uses the same codes. Not tested on an A6.

## 4. Internal hardware (MCU, boards, debug)

**No A6-specific teardown or chip ID found** (no iFixit guide, YouTube teardown or ixbt disassembly). Closest evidence is from siblings.

**Confirmed for siblings:**
- **iLife V3s: STM32F030R8T6** (LQFP64, 64 KB flash). https://github.com/kbickham/iLife_Robotic_Vaccum_v3s_Reverse_Engineer/blob/master/README.md
  - Header **J11 is SWD** (PA13 SWDIO, PA14 SWCLK).
  - ST-Link connects, but readout protection appears enabled; reads returned mostly zeros.
  - Other parts: LM224 and LM258 op-amps, unidentified motor drivers, regulators, encoder PCBs on the wheel motors, bump and IR emitter/detector pairs.
  - Cites an "Elias Kotlyar IlifeX5Disassembly" repo (now 404) for a model that seems to use the same PCB.
- **iLife V5s: STM32F030R8.** No usable debug/serial port found. https://github.com/ksya/ILIFERobot
  - Top-PCB test points: tp44, tp49, tp48 = status LEDs; tp43 = 3 V; tp47 = GND; tp52 = probably start button; tp19 = IR receiver input.
  - Wi-Fi was added by injecting IR into tp19 and reading the LEDs, plus dividers on BAT+ and DOCK+.
- **Chuwi iLife V7:** a custom-firmware project has a folder named `stm32F103vbt6`, suggesting that MCU (inferred from folder name only). Build files look like ChibiOS. https://github.com/linvinus/open_ilife , forum thread http://roboforum.ru/forum90/topic16676.html
- **ILIFE's own GitHub org** has a "Creat OTA File" tool, hinting at an OTA image format for later Wi-Fi models: https://github.com/ILIFE-HoWi/DebugTools
- **Replacement A6/X620/X623 mainboards are sold** (e.g. https://www.amazon.sa/-/en/CHALKE-Vacuum-Cleaner-Motherboard-ILIFE/dp/B0CF1XX1X3). Some listings with that title list V5/V50/V5s Pro in their item specifics. No OEM part number found.
- A V50 review says that model's board is conformal-coated and the pack is 4×18650: https://guru.wildberries.ru/article/obzor-robot-pylesos-ilife-v50-1657102183

**Inference:** The A6 (2017, same era and price tier as the V3s/V5s) very likely uses an STM32F0-class MCU, possibly the STM32F030R8, with on-chip flash only, an SWD header or pads, and readout protection enabled. Probably no external flash, no Linux SoC, no UART console. Unverified.

## 5. FCC ID

**Confirmed:**
- ILIFE's maker, **Shen Zhen ZhiYi Technology Co., Ltd.**, holds grantee code **2AO2M** (https://fccid.io/2AO2M):
  - 2AO2M-A580 (2018-06-29, internal photos: https://fccid.io/2AO2M-A580/Internal-Photos/Internal-Photos-3905012)
  - 2AO2M-A581 (2019)
  - 2AO2M-A582 (2019; later re-ID'd as 2ATUN-GC179503)
  - 2AO2M-A586 (2022)
- Grantee OI2 ("ILIFE TECHNOLOGY(HK) LIMITED") filings are Chuwi-type tablets.
- **2BGBR-A6 is not ILIFE** (grantee Shenzhen Aoxinji).

**Inference:** No FCC ID exists for the A6, as expected for an IR-only device with no intentional radio. The A580-series internal photos are the best available proxy for ILIFE board design, but they could not be opened during this research.

## 6. Error signals, faults and fixes

- The A4s and A6 signal faults mostly by **beep counts, not E-codes**: https://lifeonai.com/ilife-robot-vacuum-troubleshooting
- General ILIFE beep meanings (not A6-verified):
  - 2 beeps: bumper or cliff sensor fault.
  - 3 beeps: stuck.
  - 4 beeps: main brush jammed (fix documented for V7s: https://www.ifixit.com/Guide/iLife+V7S+(Chuwi)+Teardown+(fixing+4+beeps+issue)/101350).
  - Beeping on dock: power switch is off.
- E01/E02, E11/E12 apply to display models such as the V8s, not the A6: https://filterix.ru/blog/oshibki-robota-pylesosa-ilife-kak-vyyavit-i-ispravit-problemy/
- A4 manual error table: https://manualslib.com/manual/1616976/Ilife-A4.html?page=12 (no A6 page found).
- Common fixes:
  - Clean dock and robot contacts.
  - Replace an aged battery.
  - For circling or bumping, check wheel encoders and IR sensors first (https://www.ruki-iz-plech.ru/appliances/vacuum-cleaner/remont-robotov-pylesosov/ilife).

**Firmware updates:** No user firmware-update path found (no USB, no app). The only path is presumably SWD at the factory (inference).

## 7. Spare parts

- **Battery:** M26-4S1P / PX-B020, 14.4 V 2600 mAh (some sold as 3200 mAh).
- **Brush kits:** BBT BAMBOOST MBUS-HM-ILifA6Kit66 (https://www.amazon.com/BBT-BAMBOOST-Replacement-Compatible-Accessories/dp/B078XC33K2); https://www.robocleaners.com/en/side-brushes-filter-for-ilife-a6.html
- **Main-brush motor holder** (A6/A8/X620/X623), AliExpress link above.
- **Mainboard:** listings as above, no OEM number.
- **Accessories:** https://iliferobot.store/collections/accessories

## Gaps

Not confirmed:
- The A6's own MCU, board revision or OEM part numbers.
- Motor-driver ICs, gyro presence.
- Debug pad locations on the A6 board.
- A service manual.
- Which retail models the 2AO2M FCC filings correspond to.

**Next steps:**
1. View the 2AO2M-A580 internal photos on fccid.io.
2. Read the roboforum.ru thread and the ixbt A6 review.
3. Open the A6 and read the MCU marking. Check for an STM32F030R8T6 and a J11-style SWD header.
