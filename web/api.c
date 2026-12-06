// web/api.c — thin layer between the simulator core and JavaScript (WebAssembly via emscripten).
// No CPU or parsing logic lives here: it only keeps the page's single static state and exposes
// integer / string getters that cwrap can call without structs or pointers crossing the boundary.
//
// Build for the web: `mingw32-make web` (emcc).
// Native build for tests: `mingw32-make test_api` (gcc). Without __EMSCRIPTEN__ the KEEPALIVE
// macro expands to nothing.
//
// Strings returned to JS point into static buffers: copy them (UTF8ToString) before the next call.

#ifdef __EMSCRIPTEN__
#include <emscripten.h>
#else
#define EMSCRIPTEN_KEEPALIVE
#endif

#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

#include "cpu.h"
#include "mem.h"
#include "inst.h"
#include "run.h"
#include "disasm.h"
#include "parse.h"

// ---------------- the page's only state ----------------
static Cpu        cpu;
static AsmProgram asm_prog;              // program currently loaded (valid only when `loaded`)
static AsmProgram parse_tmp;             // result of the last api_load_source; copied on success
static Program    prog;                  // view of asm_prog.code for cpu_step
static bool       loaded     = false;
static Fault      last_fault = FAULT_NONE;
static uint32_t   steps      = 0;        // instructions completed since the last reset
static MemLog     mem_log;               // accesses of the last executed instruction
static uint32_t   mem_version = 0;       // bumped whenever memory may have changed
static char       text_buf[128];         // return area for strings (overwritten by the next call)

// ---------------- load / control ----------------

// Resets the CPU of the current program. Also (re)installs the MemLog sink, so the core only
// logs accesses made on behalf of this API.
EMSCRIPTEN_KEEPALIVE void api_reset(void) {
    cpu_init(&cpu);
    last_fault = FAULT_NONE;
    steps = 0;
    mem_log.count = 0;
    mem_set_log(&mem_log);
    mem_version++;      // cpu_init cleared memory
}

// Returns the number of errors. 0: program replaced and CPU reset.
// >0: no program is loaded any more and the CPU is reset to zero; errors via api_error_*.
EMSCRIPTEN_KEEPALIVE int api_load_source(const char *src) {
    int n = asm_parse(src, &parse_tmp);
    if(n > 0){
        // Compile failed: drop the previous program and wipe the CPU (registers, flags, memory,
        // stack) so stale state is never mistaken for the result of the broken code.
        loaded = false;
        api_reset();
        return n;
    }
    asm_prog = parse_tmp;
    prog.code = asm_prog.code;
    prog.count = asm_prog.count;
    loaded = true;
    api_reset();
    return 0;
}

// Errors of the LAST api_load_source call (0 after a successful load).
EMSCRIPTEN_KEEPALIVE int api_error_count(void) {
    return parse_tmp.error_count;
}

// 1-based source line of error i, 0 if i is out of range.
EMSCRIPTEN_KEEPALIVE int api_error_line(int i) {
    if(i < 0 || i >= parse_tmp.error_count){
        return 0;
    }
    return parse_tmp.errors[i].line;
}

// UTF-8 message of error i, "" if i is out of range.
EMSCRIPTEN_KEEPALIVE const char *api_error_msg(int i) {
    if(i < 0 || i >= parse_tmp.error_count){
        return "";
    }
    return parse_tmp.errors[i].msg;
}

// Executes one instruction. Not loaded / already halted: no-op returning FAULT_NONE and the
// MemLog keeps the accesses of the instruction that really ran last.
EMSCRIPTEN_KEEPALIVE int api_step(void) {
    if(!loaded || cpu.halted){
        return FAULT_NONE;
    }
    mem_log.count = 0;
    Fault f = cpu_step(&cpu, &prog);
    if(f == FAULT_NONE){
        steps++;
    }
    last_fault = f;
    for(int i = 0; i < mem_log.count; i++){
        if(mem_log.list[i].write){
            mem_version++;
            break;
        }
    }
    return f;
}

// Same semantics as cpu_run, but built on api_step so steps/MemLog/mem_version stay correct.
EMSCRIPTEN_KEEPALIVE int api_run(int max_steps) {
    if(!loaded){
        return FAULT_NONE;
    }
    for(int i = 0; i < max_steps; i++){
        if(cpu.halted){
            return FAULT_NONE;
        }
        Fault f = api_step();
        if(f != FAULT_NONE){
            return f;
        }
    }
    if(cpu.halted){
        return FAULT_NONE;
    }
    last_fault = FAULT_STEP_LIMIT;
    return FAULT_STEP_LIMIT;
}

// ---------------- program view ----------------

EMSCRIPTEN_KEEPALIVE int api_inst_count(void) {
    return loaded ? (int)prog.count : 0;
}

static bool inst_in_range(int i) {
    return loaded && i >= 0 && (uint64_t)i < prog.count;
}

// First label (definition order) pointing at instruction `target`, NULL if none.
static const char *label_at(int64_t target) {
    for(int i = 0; i < asm_prog.label_count; i++){
        if((int64_t)asm_prog.labels[i].target == target){
            return asm_prog.labels[i].name;
        }
    }
    return NULL;
}

// fmt_inst() text. Jumps whose target has a label print the label ("jle loop") instead of "L<n>";
// the mnemonic stays the canonical one fmt_inst prints (jng -> jle).
EMSCRIPTEN_KEEPALIVE const char *api_inst_text(int i) {
    if(!inst_in_range(i)){
        return "";
    }
    const Inst *in = &asm_prog.code[i];
    if(fmt_inst(in, text_buf, sizeof text_buf) < 0){
        return "(?)";
    }
    if(in->op == OP_JMP || in->op == OP_JCC){
        const char *name = label_at(in->dst.imm);
        char *sp = strchr(text_buf, ' ');
        if(name != NULL && sp != NULL){
            snprintf(sp + 1, sizeof text_buf - (size_t)(sp + 1 - text_buf), "%s", name);
        }
    }
    return text_buf;
}

// 1-based source line of instruction i, 0 if out of range.
EMSCRIPTEN_KEEPALIVE int api_inst_src_line(int i) {
    if(!inst_in_range(i)){
        return 0;
    }
    return asm_prog.src_line[i];
}

EMSCRIPTEN_KEEPALIVE int api_label_count(void) {
    return loaded ? asm_prog.label_count : 0;
}

EMSCRIPTEN_KEEPALIVE const char *api_label_name(int i) {
    if(!loaded || i < 0 || i >= asm_prog.label_count){
        return "";
    }
    return asm_prog.labels[i].name;
}

// Instruction index the label points at, -1 if out of range.
EMSCRIPTEN_KEEPALIVE int api_label_target(int i) {
    if(!loaded || i < 0 || i >= asm_prog.label_count){
        return -1;
    }
    return (int)asm_prog.labels[i].target;
}

// ---------------- CPU state ----------------

EMSCRIPTEN_KEEPALIVE int api_reg_count(void) {
    return REG_COUNT;
}

EMSCRIPTEN_KEEPALIVE const char *api_reg_name(int r) {
    if(r < 0 || r >= REG_COUNT){
        return "";
    }
    const char *s = reg_name((Reg)r, 64);
    return s ? s : "";
}

// 64-bit values are split so JS only receives Numbers (no BigInt). JS: hi * 2**32 + (lo >>> 0)
EMSCRIPTEN_KEEPALIVE uint32_t api_reg_lo(int r) {
    if(r < 0 || r >= REG_COUNT){
        return 0;
    }
    return (uint32_t)(cpu.reg[r] & 0xFFFFFFFFu);
}

EMSCRIPTEN_KEEPALIVE uint32_t api_reg_hi(int r) {
    if(r < 0 || r >= REG_COUNT){
        return 0;
    }
    return (uint32_t)(cpu.reg[r] >> 32);
}

// rip is an instruction index; a jump far outside the program is truncated to 32 bits.
EMSCRIPTEN_KEEPALIVE uint32_t api_rip(void) {
    return (uint32_t)cpu.rip;
}

// bit0 ZF, bit1 SF, bit2 CF, bit3 OF
EMSCRIPTEN_KEEPALIVE int api_flags(void) {
    return (cpu.zf ? 1 : 0) | (cpu.sf ? 2 : 0) | (cpu.cf ? 4 : 0) | (cpu.of ? 8 : 0);
}

EMSCRIPTEN_KEEPALIVE int api_halted(void) {
    return cpu.halted ? 1 : 0;
}

EMSCRIPTEN_KEEPALIVE int api_fault(void) {
    return last_fault;
}

EMSCRIPTEN_KEEPALIVE uint32_t api_steps(void) {
    return steps;
}

EMSCRIPTEN_KEEPALIVE const char *api_fault_name(int f) {
    switch((Fault)f){
        case FAULT_NONE:        return "NONE";
        case FAULT_MEM_OOB:     return "MEM_OOB";
        case FAULT_BAD_WIDTH:   return "BAD_WIDTH";
        case FAULT_BAD_OPERAND: return "BAD_OPERAND";
        case FAULT_BAD_OPCODE:  return "BAD_OPCODE";
        case FAULT_BAD_RIP:     return "BAD_RIP";
        case FAULT_STEP_LIMIT:  return "STEP_LIMIT";
        default:
            snprintf(text_buf, sizeof text_buf, "FAULT_%d", f);
            return text_buf;
    }
}

// ---------------- memory ----------------

EMSCRIPTEN_KEEPALIVE uint32_t api_mem_size(void) {
    return MEM_SIZE;
}

// Address of cpu.mem inside the wasm heap: JS reads HEAPU8.subarray(ptr, ptr + size) without
// copying. Only meaningful in wasm32 (native builds truncate the pointer).
EMSCRIPTEN_KEEPALIVE uint32_t api_mem_ptr(void) {
    return (uint32_t)(uintptr_t)cpu.mem;
}

// -1 if out of range (so the UI can tell it apart from byte 0xFF).
EMSCRIPTEN_KEEPALIVE int api_mem_byte(uint32_t addr) {
    if(addr >= MEM_SIZE){
        return -1;
    }
    return cpu.mem[addr];
}

// Changes whenever memory may have changed (reset, load, or an instruction that wrote memory),
// so JS can skip re-reading 64 KiB when nothing was written.
EMSCRIPTEN_KEEPALIVE uint32_t api_mem_version(void) {
    return mem_version;
}

// ---------------- memory accesses of the last executed instruction ----------------

EMSCRIPTEN_KEEPALIVE int api_access_count(void) {
    return mem_log.count;
}

EMSCRIPTEN_KEEPALIVE uint32_t api_access_addr(int i) {
    if(i < 0 || i >= mem_log.count){
        return 0;
    }
    return (uint32_t)mem_log.list[i].addr;   // logged accesses are inside MEM_SIZE
}

// Width in bytes, 0 if out of range.
EMSCRIPTEN_KEEPALIVE int api_access_size(int i) {
    if(i < 0 || i >= mem_log.count){
        return 0;
    }
    return mem_log.list[i].bytes;
}

// 1 write, 0 read (also 0 if out of range).
EMSCRIPTEN_KEEPALIVE int api_access_is_write(int i) {
    if(i < 0 || i >= mem_log.count){
        return 0;
    }
    return mem_log.list[i].write ? 1 : 0;
}
