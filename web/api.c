// web/api.c — lớp mỏng nối lõi simulator với JS (WebAssembly qua emscripten).
// KHÔNG chứa logic CPU: chỉ giữ trạng thái static và đưa ra getter số nguyên / chuỗi.
// Build web:   emcc ... (xem target `make web`)
// Build native để test bằng gcc: không có __EMSCRIPTEN__ nên macro KEEPALIVE thành rỗng.

#ifdef __EMSCRIPTEN__
#include <emscripten.h>
#else
#define EMSCRIPTEN_KEEPALIVE
#endif

#include <stdint.h>
#include <stdio.h>
#include <string.h>

#include "cpu.h"
#include "mem.h"
#include "inst.h"
#include "run.h"
#include "disasm.h"
#include "../tests/helpers.h"     // ins, R, I, MA, jmp, jcc, hlt — dùng chung với tests/ (cần -Itests)

#define CODE_CAP 64

// ---------------- trạng thái duy nhất của trang web ----------------
static Cpu      cpu;
static Inst     code[CODE_CAP];
static Program  prog;
static int      demo_id   = -1;
static Fault    last_fault = FAULT_NONE;
static uint32_t steps      = 0;          // số lệnh đã thực thi xong kể từ reset
static char     text_buf[128];           // vùng trả chuỗi cho JS (bị ghi đè ở lần gọi sau)

// ---------------- chương trình demo (chưa có parser) ----------------
static uint64_t copy_prog(const Inst *src, uint64_t n) {
    if (n > CODE_CAP) n = CODE_CAP;
    memcpy(code, src, n * sizeof *src);
    return n;
}

// trả số lệnh, 0 nếu id không tồn tại
static uint64_t build_demo(int id) {
    switch (id) {
    case 0: {   // tổng 1..10 -> eax = 55 (vòng lặp + jcc)
        Inst p[] = {
            ins(OP_MOV, R(RAX,32), I(0)),      // 0
            ins(OP_MOV, R(RCX,32), I(1)),      // 1
            ins(OP_ADD, R(RAX,32), R(RCX,32)), // 2  <- loop
            ins(OP_ADD, R(RCX,32), I(1)),      // 3
            ins(OP_CMP, R(RCX,32), I(10)),     // 4
            jcc(CC_LE, 2),                     // 5
            hlt(),                             // 6
        };
        return copy_prog(p, sizeof p / sizeof p[0]);
    }
    case 1: {   // little-endian: ghi dword rồi đọc lại từng byte
        Inst p[] = {
            ins(OP_MOV,   MA(32, 0x1000), I(0x11223344)),
            ins(OP_MOVZX, R(RAX,32), MA(8, 0x1000)),   // eax = 0x44 (byte thấp nằm ở địa chỉ thấp)
            ins(OP_MOVZX, R(RCX,32), MA(8, 0x1003)),   // ecx = 0x11
            hlt(),
        };
        return copy_prog(p, sizeof p / sizeof p[0]);
    }
    case 2: {   // cờ: 0xFFFFFFFF + 1 -> ZF=1, CF=1, OF=0
        Inst p[] = {
            ins(OP_MOV, R(RAX,32), I(-1)),
            ins(OP_ADD, R(RAX,32), I(1)),
            ins(OP_MOV, R(RCX,32), I(0x7FFFFFFF)),
            ins(OP_ADD, R(RCX,32), I(1)),              // OF=1, CF=0
            hlt(),
        };
        return copy_prog(p, sizeof p / sizeof p[0]);
    }
    case 3: {   // fault: đọc ngoài bộ nhớ -> rip dừng ở lệnh 1, eax vẫn = 7
        Inst p[] = {
            ins(OP_MOV, R(RAX,32), I(7)),
            ins(OP_MOV, R(RAX,32), MA(32, MEM_SIZE - 2)),
            hlt(),
        };
        return copy_prog(p, sizeof p / sizeof p[0]);
    }
    case 4: {   // vòng vô hạn -> Run trả STEP_LIMIT
        Inst p[] = { jmp(0) };
        return copy_prog(p, sizeof p / sizeof p[0]);
    }
    default:
        return 0;
    }
}

static const char *demo_title(int id) {
    switch (id) {
    case 0: return "Tong 1..10 (vong lap, jle)";
    case 1: return "Little-endian (mov dword, movzx byte)";
    case 2: return "Co ZF/CF/OF khi tran so";
    case 3: return "Fault: doc ngoai bo nho";
    case 4: return "Vong vo han (step limit)";
    default: return NULL;
    }
}

// ---------------- nạp / điều khiển ----------------
EMSCRIPTEN_KEEPALIVE int api_demo_count(void) { return 5; }

EMSCRIPTEN_KEEPALIVE const char *api_demo_title(int id) {
    const char *t = demo_title(id);
    return t ? t : "";
}

EMSCRIPTEN_KEEPALIVE void api_reset(void) {
    cpu_init(&cpu);
    last_fault = FAULT_NONE;
    steps = 0;
}

// 0 = ok, -1 = id sai (chương trình cũ giữ nguyên)
EMSCRIPTEN_KEEPALIVE int api_load_demo(int id) {
    if (demo_title(id) == NULL) return -1;
    uint64_t n = build_demo(id);
    if (n == 0) return -1;
    prog.code  = code;
    prog.count = n;
    demo_id = id;
    api_reset();
    return 0;
}

// Trả Fault (số). Đã halted: no-op, không đếm bước.
EMSCRIPTEN_KEEPALIVE int api_step(void) {
    if (demo_id < 0 || cpu.halted) return FAULT_NONE;
    Fault f = cpu_step(&cpu, &prog);
    if (f == FAULT_NONE) steps++;
    last_fault = f;
    return f;
}

// Không gọi cpu_run vì UI cần biết số bước đã chạy; ngữ nghĩa giữ giống cpu_run.
EMSCRIPTEN_KEEPALIVE int api_run(int max_steps) {
    if (demo_id < 0) return FAULT_NONE;
    for (int i = 0; i < max_steps; i++) {
        if (cpu.halted) return FAULT_NONE;
        Fault f = api_step();
        if (f != FAULT_NONE) return f;
    }
    if (cpu.halted) return FAULT_NONE;
    last_fault = FAULT_STEP_LIMIT;
    return FAULT_STEP_LIMIT;
}

// ---------------- trạng thái CPU ----------------
EMSCRIPTEN_KEEPALIVE int api_reg_count(void) { return REG_COUNT; }

EMSCRIPTEN_KEEPALIVE const char *api_reg_name(int r) {
    if (r < 0 || r >= REG_COUNT) return "";
    const char *s = reg_name((Reg)r, 64);
    return s ? s : "";
}

// 64-bit tách đôi để JS chỉ nhận Number (tránh BigInt). JS ghép: hi * 2**32 + (lo >>> 0)
EMSCRIPTEN_KEEPALIVE uint32_t api_reg_lo(int r) {
    if (r < 0 || r >= REG_COUNT) return 0;
    return (uint32_t)(cpu.reg[r] & 0xFFFFFFFFu);
}
EMSCRIPTEN_KEEPALIVE uint32_t api_reg_hi(int r) {
    if (r < 0 || r >= REG_COUNT) return 0;
    return (uint32_t)(cpu.reg[r] >> 32);
}

EMSCRIPTEN_KEEPALIVE uint32_t api_rip(void) { return (uint32_t)cpu.rip; }   // v1: chỉ số lệnh, nhỏ

// bit0 ZF, bit1 SF, bit2 CF, bit3 OF
EMSCRIPTEN_KEEPALIVE int api_flags(void) {
    return (cpu.zf ? 1 : 0) | (cpu.sf ? 2 : 0) | (cpu.cf ? 4 : 0) | (cpu.of ? 8 : 0);
}

EMSCRIPTEN_KEEPALIVE int      api_halted(void) { return cpu.halted ? 1 : 0; }
EMSCRIPTEN_KEEPALIVE int      api_fault(void)  { return last_fault; }
EMSCRIPTEN_KEEPALIVE uint32_t api_steps(void)  { return steps; }

EMSCRIPTEN_KEEPALIVE const char *api_fault_name(int f) {
    switch ((Fault)f) {
    case FAULT_NONE:       return "NONE";
    case FAULT_BAD_RIP:    return "BAD_RIP";
    case FAULT_MEM_OOB:    return "MEM_OOB";
    case FAULT_STEP_LIMIT: return "STEP_LIMIT";
    default:
        snprintf(text_buf, sizeof text_buf, "FAULT_%d", f);   // fault khác: thêm case khi có
        return text_buf;
    }
}

// ---------------- bộ nhớ ----------------
EMSCRIPTEN_KEEPALIVE uint32_t api_mem_size(void) { return MEM_SIZE; }

// -1 nếu ngoài vùng (để UI phân biệt với byte 0xFF)
EMSCRIPTEN_KEEPALIVE int api_mem_byte(uint32_t addr) {
    if (addr >= MEM_SIZE) return -1;
    return cpu.mem[addr];
}

// ---------------- hiển thị code ----------------
EMSCRIPTEN_KEEPALIVE int api_inst_count(void) { return demo_id < 0 ? 0 : (int)prog.count; }

EMSCRIPTEN_KEEPALIVE const char *api_inst_text(int i) {
    if (demo_id < 0 || i < 0 || (uint64_t)i >= prog.count) return "";
    if (fmt_inst(&code[i], text_buf, sizeof text_buf) < 0) return "(?)";
    return text_buf;
}