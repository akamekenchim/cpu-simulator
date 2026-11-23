#include "mem.h"
#include "cpu.h"
#include <stdbool.h>
#include <stdint.h>

#include "mem.h"

static bool width_ok(int bytes) {
    if(bytes != 1 && bytes != 2 && bytes != 4 && bytes != 8){
        return false;
    }    
    else{
        return true;
    }
}

static bool in_range(uint64_t addr, int bytes) {
    if(addr >= MEM_SIZE){
        return false;
    }
    if(addr < MEM_SIZE && addr + bytes > MEM_SIZE){
        return false;
    }
    // if overflow -> addr + bytes smaller than addr
    if(addr < MEM_SIZE && addr + bytes <= addr){
        return false;
    }

    return true;
}

Fault mem_read(const Cpu *c, uint64_t addr, int bytes, uint64_t *out) {
    if (!width_ok(bytes))       return FAULT_BAD_WIDTH;
    if (!in_range(addr, bytes)) return FAULT_MEM_OOB;

    uint64_t v = 0;
    for (int i = 0; i < bytes; i++) {
        v |= ((uint64_t)c->mem[addr + i] << (i*8)); 
    }
    *out = v;
    return FAULT_NONE;
}

Fault mem_write(Cpu *c, uint64_t addr, int bytes, uint64_t value) {
    if(!width_ok(bytes)){
        return FAULT_BAD_WIDTH;
    }
    if(!in_range(addr, bytes)){
        return FAULT_MEM_OOB;
    }
    uint64_t v = value;
    for (int i = 0; i < bytes; i++) {
        c->mem[addr + i] = (uint8_t)(v & ((1 << 8) - 1));
        v >>= 8;
    }
    return FAULT_NONE;
}

uint64_t ea_calc(const Cpu *c, const MemRef *m) {
    uint64_t addr = (uint64_t)m->disp;   // -8 -> 0xFFFF...FFF8; cộng vào sẽ quấn đúng như trừ 8
    if(m->has_base){
        addr += c->reg[m->base];
    }
    if(m->has_index){
        addr += c->reg[m->index] * m->scale;
    }
    return addr;
}