# ILIFE A6 reverse-engineering research

Research notes for making an ILIFE A6 robot vacuum (2017, IR-controlled, no Wi-Fi) work better by extracting, editing and reflashing its firmware — or replacing its controller.

## Contents
- [`01-model-info.md`](01-model-info.md) — specs, variants, sibling models, internal hardware, IR codes, FCC, faults, spare parts.
- [`02-firmware-extraction.md`](02-firmware-extraction.md) — how to dump the firmware (SWD/UART), read-out protection and bypasses, Ghidra analysis, patching and reflashing, and the board-swap alternative. Includes a step-by-step plan and shopping list.
- [`03-community-projects.md`](03-community-projects.md) — every public ILIFE hack/RE project found, ranked by relevance, plus the merged A-series IR code table.

## The short version
1. **Nobody has publicly reverse-engineered the A6 itself.** No teardown, firmware dump, or MCU ID exists for it. The closest work is on sibling/same-class robots (ILIFE V3s/V5s, Ecovacs C250, E.ZICLEAN CUBE).
2. **The A6 is a bare-metal microcontroller robot**, almost certainly an STM32F0/F1-class ARM chip (or a GD32 clone) — *not* a Linux computer, so tools like Valetudo do **not** apply.
3. **Two realistic routes to "make it better":**
   - **Firmware route:** open it, find the SWD pads (PA13/PA14), try to dump over SWD with OpenOCD. If read-out protection is on, it gets hard (glitch attacks). Then analyze in Ghidra, patch cleaning/motor/sensor logic, reflash.
   - **Board-swap route:** keep the motors, sensors and battery; replace the controller with an ESP32 or Raspberry Pi. Sidesteps firmware protection entirely; you re-implement the behavior (and the safety).
4. **The easiest win with no disassembly:** the A6 very likely accepts the ILIFE A-series **NEC IR codes** (Start/Stop `0x02AA22DD`, Home `0x02AA8877`, etc.). An ESP32 + IR LED can automate and schedule it today. See `03-community-projects.md`.
5. **Safety:** don't touch battery-charge or cliff-sensor logic without understanding it — risks are fire and the robot falling down stairs. Always keep a verified stock backup before flashing.

## First concrete step
Open the robot, photograph the main board, and read the markings on the largest chip. That single fact (STM32F0 vs STM32F1 vs GD32) determines the whole firmware path.

---
*All findings carry source URLs and are labelled verified vs. inferred. This is desk research; nothing here has been tested on a physical A6.*
