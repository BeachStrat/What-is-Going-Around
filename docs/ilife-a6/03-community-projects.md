# ILIFE robot vacuum hacking and reverse engineering: community projects

## Bottom line
- **The A6 itself:** No public project was found that hacks, re-firmwares, dumps firmware from, or replaces the controller of an ILIFE A6. Searched GitHub (repos and code), Hackaday and hackaday.io, forum snippets, and Chinese and Russian sources.
- **IR control is the strongest lead.** Several sources agree on one ILIFE "A-series" NEC IR code family:
  - NEC 32-bit, address byte 0x55, written as `0x02AAxxxx` MSB-first; Flipper writes it as NECext address `40 55`.
  - Clean/Start/Stop is `0x2AA22DD`.
  - Published for the A4s (Flipper IRDB), the A4 (VacIR) and an "iLife 50" (Russian Tasmota post).
- **The A6 probably uses the same codes (inference, untested).** A Gadgeteer A6 review (snippet only, https://the-gadgeteer.com/?p=225048) says the A6 remote "appears to be the exact same remote as the A4's" with different button labels. Battery listings group the A4/A4s/A6/A7/A8/A9/V7, weakly suggesting a shared platform.
- **Board-level work exists only for the V3s/V5s (STM32F030R8) and the V7 (STM32F103VBT6).** These are the closest guides for opening an A6. Expect a similar STM32 MCU with SWD pads and probably read-out protection.

### Merged A-series NEC code table
| Button | NEC 32-bit (MSB) | Sources |
|---|---|---|
| Clean / Start-Stop | 0x02AA22DD | Flipper A4s, VacIR, iLife 50 post |
| Up / Forward | 0x02AA55AA | Flipper, VacIR |
| Down | 0x02AA6699 | Flipper |
| Left | 0x02AA33CC | Flipper, VacIR |
| Right | 0x02AA44BB | VacIR (raw only in Flipper) |
| Home / Dock | 0x02AA8877 | Flipper, VacIR, iLife 50 post |
| Spiral / Spot | 0x02AA7788 | Flipper, VacIR ("Kreis"), iLife 50 post |
| Edge | 0x02AA9966 | Flipper, VacIR, iLife 50 post |
| Max / suction | 0x02AA6699 per VacIR | Same value as Flipper's "Down"; possibly a labeling mix-up |

The **V3/V5/V8/X5 family uses a different remote** (raw only, 4500/4350 µs header rather than NEC's 9000/4500). Don't mix the two families.

---

## Results, ranked by relevance to the A6

### 1. Flipper-IRDB: iLife A4s remote and A4s charger homing beacon
- https://github.com/UberGuidoZ/Flipper-IRDB/tree/main/Vacuum_Cleaners/iLife (`iLife_A4s_Vacuum.ir`, `iLife_Charger_A4s_Vacuum.ir`, `iLife_V3_V5_V8_X5.ir`)
- Mirror: https://raw.githubusercontent.com/olkham/irblaster-data/main/catalog/remotes/1935.json (attributed to Lucaslhm/Flipper-IRDB, CC0)
- Decoded NECext codes for the A4s, plus a raw capture of the **dock's homing beacon** (38 kHz, ~9000/4500 header, repeating frames). Useful for emulating or understanding docking.

### 2. ostpol/VacIR: ESP8266 IR remote for the iLife A4
- https://github.com/ostpol/VacIR (VacIR.ino)
- ESP8266 web server sends `irsend.sendNEC(code,32)` on GPIO13; 8 buttons. Supplies the Right code (0x2AA44BB). The most directly reusable A6 candidate.

### 3. iLife 50 remote codes captured with Tasmota (Russian)
- https://mysku.club/blog/aliexpress/78336.html ; also https://www.elektroda.com/rtvforum/topic3933390.html
- Tasmota IR JSON: NEC 32-bit, `0x2AA22DD` Start/Stop, `0x2AA8877` home, `0x2AA7788` local, `0x2AA9966` edge. Snippets only; source page not confirmed.

### 4. ksya/ILIFERobot and blakadder/ILIFERobot: WiFi/MQTT retrofit for the V5s
- https://github.com/ksya/ILIFERobot and https://github.com/blakadder/ILIFERobot
- V5s (V3s and Medion MD 18500 are the same platform). A NodeMCU wired inside:
  - IR signal injected at tp19 to emulate the remote
  - Status LEDs read at tp44, tp49, tp48
  - Dock and battery voltage via 10k/100k dividers
  - 3V at tp43, GND at tp47
- MCU is STM32F030R8; no debug or serial port found.
- blakadder's fork adds a Home Assistant MQTT vacuum schema, charging flag, locate command and battery calibration.
- **Best template for an in-robot A6 ESP mod.**

### 5. kbickham/iLife_Robotic_Vaccum_v3s_Reverse_Engineer
- https://github.com/kbickham/iLife_Robotic_Vaccum_v3s_Reverse_Engineer (Jan–Feb 2020)
- Identified STM32F030R8T6, LM224/LM258 op-amps, motor drivers. Traced J11 to SWD (SWDIO PA13, SWCLK PA14). Mapped candidate UART/I2C pins (untested). Labeled PCB photos.
- ST-Link connected but reads returned mostly nulls (RDP), so no dump. Goal was rewriting the firmware.

### 6. linvinus/open_ilife: custom firmware for the Chuwi iLife V7
- https://github.com/linvinus/open_ilife
- Replacement firmware source for an STM32F103VBT6; layout looks like ChibiOS (inferred). Links to roboforum.ru topic16676.
- **The only open replacement-firmware project found for any ILIFE model.**

### 7. pimuzzo/ilifev7s-rest-remote: ESP8266 REST IR remote for the V7s
- https://github.com/pimuzzo/ilifev7s-rest-remote
- REST actions wake_up, clean, stop, spot, home, edge. Covered by Hackaday: https://hackaday.com/2019/10/20/making-a-robot-cleaner-even-smarter

### 8. auveele/irbeacon and infeeeee's LIRC gist for the Chuwi iLife X5
- https://github.com/auveele/irbeacon and https://gist.github.com/infeeeee/ed59db471c0e030bdb711c10083b03e5 (2018-09-10)
- Arduino/ESP8266 IR beacon with X5 control; LIRC raw config. 38 kHz, 8800/4400 µs header.

### 9. LeoRauschenberger/iLife-robot-start-stop
- https://github.com/LeoRauschenberger/iLife-robot-start-stop
- V5s Pro. Arduino IR sketch that starts the robot and sends it home on a schedule.

### 10. guatedude2/homebridge-ilifecontroller
- https://github.com/guatedude2/homebridge-ilifecontroller
- Homebridge plugin "for hacked iLife Robot Vacuums"; the hack itself is not described.

### 11. ILIFE A11 rooting and the remote-bricking story (different platform)
- https://hackaday.com/2025/10/24/robot-phone-home-or-else
- https://www.tomshardware.com/tech-industry/big-tech/manufacturer-issues-remote-kill-command-to-nuke-smart-vacuum-after-engineer-blocks-it-from-collecting-data-user-revives-it-with-custom-hardware-and-python-scripts-to-run-offline
- https://80.lv/articles/programmer-discovers-his-smart-vacuum-was-spying-on-him
- A11 (Oct–Nov 2025): Allwinner A33 running TinaLinux, a GD32F103 MCU for motors and sensors, lidar, remote root via rtty. After telemetry was blocked the vendor allegedly remote-killed it; revived with custom hardware, Python and a Raspberry Pi joystick.
- Relevant only to newer Linux/lidar ILIFE models. Notably, ILIFE uses a GD32F103 as the motor/sensor MCU there.

### 12. ILIFE-HoWi/DebugTools
- https://github.com/ILIFE-HoWi/DebugTools (~2019)
- "ilife robot debug tools" with a "Creat OTA File" folder. Possibly vendor tooling for WiFi models; unverified.

### 13. maximedeprince/ha-ilife
- https://github.com/maximedeprince/ha-ilife ; https://community.home-assistant.io/t/ilife-robot-vacuum-integration-custom-component-lovelace-card/1019951
- Home Assistant integration on the ILIFEHOME **cloud** API (tested on a V3x). Does nothing for IR-only models like the A6.

### 14. Home Assistant forum threads (snippets only)
- A7: https://community.home-assistant.io/t/ilife-a7-vacuum-is-it-possible-to-connect/310045. A reply suggests IR emulation plus custom WiFi status reading.
- Generic IR vacuum: https://community.home-assistant.io/t/how-to-create-device-for-ir-controlled-robot-vacuum/300337. Broadlink learned-IR Template Vacuum.

### 15. Homey community: ILIFE V3S/V5S
- https://community.homey.app/t/ilife-v3s-v5s-robot-vacuum/63741 (snippets only)
- A user built the blakadder ESP mod with MQTT flows; notes the Medion MD 18500 is the same robot.

---

## Dead ends and unverified claims
- **No A6-specific material anywhere** (no teardown, UART log, firmware dump, schematic, motor pinout or board swap) in English, Chinese (CSDN, Zhihu, Bilibili, 52pojie) or Russian.
- **Nothing on Reddit, Instructables, YouTube, EEVblog or Electronics StackExchange.** Reddit and YouTube couldn't be browsed directly, so a video may exist that wasn't found.
- **"A6 uses the A4/A4s codes"** is an inference, not tested on an A6.
- **No A6 MCU identification.** "STM32 with RDP, SWD header" is extrapolated from the V3s/V5s and V7 work.

## Access limits during research
Unreachable: community.homey.app, community.home-assistant.io, hackaday.com, mysku.club, elektroda.com, roboforum.ru. Results from these come from search-engine snippets only.

## Suggested next steps for an A6
1. Try the NEC table above with an ESP8266/ESP32 plus an IR LED (VacIR or ESPHome `transmit_nec`). If anything is off, capture the A6's own remote with an IR receiver.
2. For status and battery reading, follow ksya's internal-wiring approach: find the IR receiver output, LED driver lines and test points on the A6 board.
3. To go deeper, look for an SWD header as kbickham did. Expect read-out protection; treat open_ilife (V7) as the closest reference for replacement firmware.
