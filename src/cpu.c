#include <string.h>
#include "cpu.h"

void cpu_init(Cpu *c){
    memset(c, 0, sizeof(Cpu));
}

uint64_t reg_read(const Cpu *c, Reg r, int bits){
    uint64_t full = c->reg[r];
    if(bits == 64){
        return full;
    }
    else if(bits == 32){
        uint64_t mask = ((1ULL << 32) - 1);
        return (full & mask);
    }
    else if(bits == 16){
        uint64_t mask = ((1ULL << 16) - 1);
        return (full & mask);
    }
    else if(bits == 8){
        uint64_t mask = ((1ULL << 8) - 1);
        return (full & mask);
    }
    else{ // error, temporary
        return full;
    }
}

void reg_write(Cpu *c, Reg r, int bits, uint64_t value){
    if(bits == 64){
        c->reg[r] = value;
    }
    else if(bits == 32){
        c->reg[r] = 0ULL;
        c->reg[r] |= (value & (uint64_t)((1ULL << 32) - 1));
    }
    else if(bits == 16){
        uint64_t mask = ((uint64_t)((1ULL << 48) - 1) << 16ULL) ;
        c->reg[r] &= (mask);
        c->reg[r] |= (value & (uint64_t)((1ULL << 16) - 1));
    }
    else if(bits == 8){
        uint64_t mask = ((uint64_t)((1ULL << 56) - 1) << 8ULL) ;
        c->reg[r] &= (mask);
        c->reg[r] |= (value & (uint64_t)((1ULL << 8) - 1));
    }
    else { // error, temporary
        c->reg[r] = value;
    }
}