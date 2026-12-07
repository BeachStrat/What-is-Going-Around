# Dumping, analyzing, modifying and reflashing ILIFE A6 firmware

**Scope / legality:** This covers modifying hardware you own (right-to-repair). The main *technical* gatekeeper is the MCU's read-out protection, not law.

**Confidence labels:** **[VERIFIED]** = supported by a cited source; **[INFERRED]** = reasoned from verified facts about the device class; **[ASSUMPTION]** = plausible but unconfirmed for the A6. The key caveat up front: **no public teardown identifies the exact MCU inside the ILIFE A6.** The chip identity below is inferred from closely related robots and must be confirmed by reading the markings on your own board.

**Tooling caveat:** Several key sites (hackaday.io, fccid.io, swarm.ptsecurity.com and others) were unreachable during this research; those findings come from search snippets and should be opened and verified directly.

---

## 1. What MCU does the ILIFE A6 use?

**What the A6 is [VERIFIED]:** a 2017 bare-metal robot vacuum. **No Wi-Fi, no app, no mapping, no cloud** — controlled by a bundled IR remote, with cliff sensors, auto-charge and scheduling. A simple microcontroller-driven robot, not a Linux computer. (https://www.epey.co.uk/robot-vacuum/ilife-a6.html , https://en.techreviewer.de/ilife-a6/)

**Exact chip: UNCONFIRMED [ASSUMPTION].** No A6/X623 teardown or FCC internal-photo set naming the processor was found. Read the chip markings yourself: look for a ~48–100-pin LQFP, the largest IC on the main PCB, marked `STM32F...`, `GD32F...`, or occasionally an MM32/APM32/CKS clone.

**Why STM32F0/F1-family (or a GD32 clone) is the strong bet [INFERRED]** — two comparable, same-era, same-price bare-metal robots are documented:
- **Ecovacs C250** (`rob-vacuum`): **STM32F030RBT6** (Cortex-M0), Allegro A4950 motor drivers, LM224 op-amp, SII S-8254A battery-protection IC. **[VERIFIED]** https://github.com/kennethlimcp/rob-vacuum
- **E.ZICLEAN CUBE** (`geomatsi/e.ziclean-cube`): **STM32F101VBT6** (Cortex-M3), KXCJ9 accelerometer, LM324 op-amps, TM1668 display driver, S-8254A battery protection. Fully reverse-engineered incl. motor/sensor GPIO maps. **[VERIFIED]** https://github.com/geomatsi/e.ziclean-cube

Both land in the **STM32F0 (Cortex-M0) / STM32F1 (Cortex-M3)** space. **GD32F103 is a pin-and-register clone of STM32F103**, common in cheap Chinese appliances, so a GD32 part is a realistic alternative. Note the related A11 teardown found a **GD32F103** as the motor/sensor MCU.

**Bottom line:** treat the A6 as "an STM32F0/F1-class Cortex-M part (or GD32 equivalent) driving motors/sensors directly." Confirm by eye before buying tools — the dumping method and RDP story differ between F0 and F1.

---

## 2. Practical dumping methods

### A) SWD (preferred) — ST-Link / J-Link / CMSIS-DAP + OpenOCD or pyOCD
STM32/GD32 parts expose a 2-wire **SWD** port: **SWDIO = PA13, SWCLK = PA14**, plus **NRST**, **3V3**, **GND**. On the e.ziclean CUBE these came out on a header alongside UART. **[VERIFIED]**

**Find the pads:** look near the MCU for a row of 4–6 vias/test-pads or an unpopulated header. Buzz them with a multimeter: continuity to PA13/PA14 = SWD; a pad at ~3.3 V = VDD; chassis/battery-negative = GND; a pad that pulses on boot = UART TX.

**Wiring:** SWDIO↔SWDIO, SWCLK↔SWCLK, GND↔GND, NRST↔RST. Power from the board's own supply or feed 3V3 from the probe, not both.

**Dump with OpenOCD** (adjust target cfg to the real chip; GD32F1 works under the stm32f1 target):
```
openocd -f interface/stlink.cfg -f target/stm32f1x.cfg \
  -c "init; reset halt; flash read_bank 0 dump.bin; exit"
```
Flash base is **0x08000000**. pyOCD is an alternative front-end. A **Shark** robot was dumped this way because the debug interfaces were intact — a realistic best case. **[VERIFIED]**

### B) UART / system bootloader (BOOT0)
STM32/GD32 have a factory ROM bootloader. Tie **BOOT0 = 1** at reset, then talk the ST UART protocol on **PA9 (TX)/PA10 (RX)** with `stm32flash` or STM32CubeProgrammer. The bootloader's **Read Memory command is disabled when RDP is active**, so this only dumps if protection is off. Mainly useful for re-flashing later. **[VERIFIED]**

### C) External SPI flash (only if present)
Bare-metal robots like this usually store firmware **in the MCU's internal flash**, so there is often **no external flash chip**. If you see an 8-pin SOIC marked `25Q…`, clip a **CH341A** programmer on and read with **flashrom**. Unlikely to hold the control firmware here. **[INFERRED]**

---

## 3. Read-out protection (RDP / GD32 security) — the real obstacle

**Detect it first.** Attempt an SWD connect + read. If `flash read_bank` returns all `0x00`/`0xFF` or OpenOCD reports locked/access-denied, protection is on. On STM32 read the option bytes to see the **RDP level**. **[VERIFIED]**

**Levels [VERIFIED]:**
- **RDP Level 0** — open; dump freely. Many cheap appliances ship like this.
- **RDP Level 1** — debug read blocked, but **disabling it triggers a mass erase** (you lose the firmware). RAM debug still possible.
- **RDP Level 2** — debug permanently disabled, no downgrade. **STM32F1 does not support Level 2** (F1 maxes at Level 1).

**Documented bypass research (physical access, high level):**
- **Obermaier & Tatschner, WOOT '17** — three attacks on **STM32F0**: Cold-Boot Stepping, Security Downgrade, debug-interface exploit. https://www.usenix.org/conference/woot17/workshop-program/presentation/obermaier
- **STM32F1 RDP-1 bypass (Schink/Obermaier/Moczek)** — power-glitch + Flash-Patch-Breakpoint, open-source on a **Raspberry Pi Pico** ("picopwner"). Tested on an RDP-locked Blue Pill. https://github.com/CTXz/stm32f1-picopwner , https://hackaday.com/2023/02/05/need-to-dump-a-protected-stm32f0x-use-your-pico
- **GD32 clones:** weaker. **CVE-2020-13472** — GD32F103 RDP defeated via the debug interface using the DMA engine (flash→SRAM→out). https://www.incibe.es/en/incibe-cert/early-warning/vulnerabilities/cve-2020-13472 ; https://swarm.ptsecurity.com/gigavulnerability-readout-protection-bypass-on-gigadevice-gd32-mcus/

**Difficulty / what applies:**
- RDP **off** → trivial, just dump (likely for a cheap offline robot). Try first.
- **RDP-1 on STM32F1** → Pico glitch attack; moderate difficulty.
- **STM32F0** → WOOT'17 techniques; more involved.
- **GD32 clone** → DMA-debug bypass (CVE-2020-13472), comparatively easy.
- **RDP-2 (F0/F4 only)** → effectively a dead end without lab attacks. F1 can't reach it — good news if your A6 is an F1.

---

## 4. Analysis — loading the raw Cortex-M binary into Ghidra

1. **Import** `dump.bin` as **Raw Binary**, Language = **ARM Cortex little-endian** (`ARM:LE:32:Cortex`).
2. **Base address = 0x08000000** (STM32/GD32 internal-flash base).
3. **Validate via the vector table:** word[0] = initial stack pointer (into SRAM, ~0x2000xxxx); word[1] = reset vector (into flash, 0x080xxxxx with bit0 set for Thumb). If word[1] with the low bit masked lands in flash, the base is right.
4. **Peripheral maps via SVD:** run **SVD-Loader-Ghidra** with the CMSIS **.svd** for your exact chip, so `GPIOx`, `TIMx`, `ADCx`, `USARTx`, `DMA`, `RCC` become readable. https://github.com/leveldown-security/svd-loader-ghidra
5. **Find the control logic** (this is how e.ziclean CUBE was mapped):
   - **Motors:** timer channels driving PWM (CUBE: wheels on TIM4 PB6–PB9, brush/pump on TIM3). Trace writes to `TIMx->CCRn` and the H-bridge direction GPIOs.
   - **Sensors:** cliff + obstacle IR read through **ADC** channels; find the thresholds compared against them.
   - **Cleaning state machine:** the main loop / SysTick or timer ISR that sequences modes (spiral, edge-follow, random bounce). Branches keyed on bump/cliff values reveal behavior to change. Look for a mode/parameter table in flash.

---

## 5. Modifying and reflashing

**Back up first, always.** Keep an untouched `dump.bin` plus a readout of the **option bytes** before changing anything. e.ziclean-cube ships a `factory()` OpenOCD helper to restore stock firmware — a good model.

**Patch vs. rewrite:**
- **Patch** (lowest risk): change constants in place — ADC cliff/bump thresholds, PWM duty for motor speeds, dwell/turn timings, spiral-vs-edge ratios. Keep the patch length-neutral; re-checksum if the firmware self-verifies.
- **Rewrite** (highest effort): build your own firmware for the exact part (`thumbv7m-none-eabi` + `stm32f1xx-hal`, or STM32Cube/C). Only realistic once GPIO/timer/ADC mapping is understood.

**Reflash:** `openocd ... -c "program new.bin 0x08000000 verify reset"` over SWD, or `stm32flash` over UART (BOOT0=1).

**Risk notes (serious):**
- **Bricking:** mis-set option bytes or a bad vector table and it won't boot. Recoverable via SWD unless locked to RDP-2.
- **Battery safety [CRITICAL]:** Li-ion charge control may run in MCU firmware. A bug can **overcharge/overheat the pack**. Don't touch charge-current/termination logic unless you fully understand it; keep the hardware S-8254A protection IC in place; bench-test with supervision.
- **Cliff-sensor safety:** these stop the robot falling down stairs. A bug that ignores/inverts the cliff ADC logic → the robot drives off a ledge. Test cliff behavior over a safe edge, every build.
- Validate motor-current limits so a stalled brush can't overheat a driver.

---

## 6. Alternative path — replace the brain entirely

**Valetudo does NOT apply to the A6. [VERIFIED]** Valetudo is a cloud-replacement that runs alongside rooted vendor firmware on **Linux-based** robots (armv7/aarch64 SoCs). The A6 has no Linux, no Wi-Fi, no SoC, so there's nothing for Valetudo to run on. https://valetudo.cloud/pages/general/supported-robots/

**What does work — board swap ("keep the chassis, replace the controller"):**
- Keep the **mechanics**: motors, wheel encoders, brush/pump motors, IR cliff/bump sensors, battery + its protection IC.
- Replace the controller with your own: **ESP32** (Wi-Fi/BLE, cheap), **Arduino/STM32 dev board**, or a **Raspberry Pi** for **ROS/ROS2** navigation, SLAM and lidar. Drive the existing motors through the existing (or new) H-bridge; read sensors via ADC/GPIO.
- This is the pattern of **rob-vacuum** (Ecovacs) and **e.ziclean-cube** (full custom Rust firmware on the original STM32). **[VERIFIED]**

Trade-off: a board swap sidesteps RDP entirely (no original firmware needed) and gives unlimited control, at the cost of re-implementing cliff/charge safety yourself.

---

## 7. Existing attempts to dump ILIFE firmware specifically

**None found. [VERIFIED — negative result].** No ILIFE-specific firmware dump, MCU-naming teardown, SWD pinout, or forum thread surfaced. The closest transferable work is on same-class bare-metal robots: **Ecovacs C250 (STM32F030RBT6)** and **E.ZICLEAN CUBE (STM32F101VBT6)** — treat those as templates.

---

## Recommended step-by-step plan

1. **Open the robot; photograph the main PCB.** Read the largest IC's markings (STM32Fxx / GD32Fxx / clone, pin count). This single fact drives everything.
2. **Locate pads:** buzz out SWDIO(PA13)/SWCLK(PA14)/NRST/3V3/GND and UART TX(PA9)/RX(PA10). Note any unpopulated header.
3. **Try an open dump over SWD** (OpenOCD, correct target cfg). If it works, protection was off — **back up** `dump.bin` + option bytes immediately.
4. **If locked:** read RDP level. STM32F1 RDP-1 → Pico glitch; STM32F0 → WOOT'17; GD32 → DMA-debug bypass; RDP-2 on F0 → stop, consider board swap.
5. **Analyze** in Ghidra: base 0x08000000, validate via vector table, run SVD-Loader, map TIM (motors), ADC (cliff/bump), the state machine.
6. **Patch conservatively** (thresholds/PWM/timings), length-neutral, reflash via SWD with `verify`, test cliff + charging every iteration.
7. **If dumping is blocked or you want bigger changes:** do the **ESP32/Pi board swap**, reusing motors/sensors.

## Tools / shopping list
- **SWD probe:** ST-Link V2 clone or J-Link; CMSIS-DAP also works.
- **OpenOCD** + **STM32CubeProgrammer** / **stm32flash** / **pyOCD** (free).
- **3.3 V USB-UART adapter** for the bootloader path.
- **Multimeter** (continuity) + magnifier for pad-hunting and chip ID.
- **Soldering iron + fine wire**; pogo pins or SOIC-8 test clip.
- **Raspberry Pi Pico** only if glitching an RDP-1 STM32F1 (picopwner).
- **CH341A + flashrom** only if an external SPI-flash chip is present (unlikely).
- **Bench PSU** for safe charge testing; **Ghidra** + the right CMSIS **.svd** + **SVD-Loader-Ghidra**.
- For a board swap: **ESP32** or **Raspberry Pi**, a motor driver if not reusing the stock one, jumper wiring.

**Biggest open item:** confirm the A6's actual MCU by reading the chip markings — the exact dumping/RDP path depends on whether it's STM32F0, STM32F1, or a GD32 clone.
