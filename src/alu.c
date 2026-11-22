#include "alu.h"

static uint64_t width_mask(int bits) {
    if(bits < 64 && bits >= 0){
        uint64_t mask = (uint64_t)((1ULL << bits) - 1);
        return mask;
    }
    else if(bits == 64){
        uint64_t mask = ~(uint64_t)0;
        return mask;
    }
    else{ // error case
        return (uint64_t)0;
    }
}

static uint64_t sign_bit(int bits) {
    return (uint64_t)(1ULL << (bits-1));
}

static void set_zf_sf(Cpu *c, uint64_t r, int bits) {
    uint64_t mask = width_mask(bits);
    uint64_t value = (r & mask);
    c->zf = (value == 0) ? 1:0;
    c->sf = (value & sign_bit(bits)) > 0 ? 1:0;
}

uint64_t alu_add(Cpu *c, uint64_t a, uint64_t b, int bits) {
    uint64_t m = width_mask(bits);
    uint64_t s = sign_bit(bits);
    a &= m;
    b &= m;
    uint64_t r = (a + b) & m;
    set_zf_sf(c, r, bits);

    c->cf = (r < a) ? 1 : 0;
    // sign bits equal to each other
    c->of = 0;
    if((a & s) - (b & s) == 0){
        c->of = ((r ^ a) >> (bits - 1)) & 1;
    }
    (void)s;
    return r;
}

uint64_t alu_sub(Cpu *c, uint64_t a, uint64_t b, int bits) {
    uint64_t m = width_mask(bits);
    uint64_t s = sign_bit(bits);
    a &= m;
    b &= m;
    uint64_t r = (a - b) & m;

    set_zf_sf(c, r, bits);
    c->cf = (r > a) ? 1 : 0;
    c->of = 0;
    if((a & s) - (b & s) != 0){
        c->of = ((r ^ a) >> (bits - 1)) & 1;
    }
    (void)s;
    return r;
}

void alu_cmp(Cpu *c, uint64_t a, uint64_t b, int bits) {
    (void)alu_sub(c, a, b, bits);
}