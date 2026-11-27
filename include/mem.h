#ifndef MEM_H
#define MEM_H

#include <stdint.h>
#include <stdbool.h>
#include "cpu.h"


typedef struct {
    bool    has_base, has_index;
    Reg     base, index;
    int     scale;      
    int64_t disp;       
} MemRef;

// bytes = 1/2/4/8. Lỗi -> không đổi bộ nhớ, không đổi *out.
Fault    mem_read (const Cpu *c, uint64_t addr, int bytes, uint64_t *out);
Fault    mem_write(Cpu *c, uint64_t addr, int bytes, uint64_t value);
uint64_t ea_calc  (const Cpu *c, const MemRef *m);   // AGU: không fault, không cờ

/**
 * One successful memory access made by mem_read/mem_write.
 * addr:  first byte touched
 * bytes: access width (1/2/4/8)
 * write: true for mem_write, false for mem_read
 */
typedef struct { uint64_t addr; int bytes; bool write; } MemAccess;

#define MEM_LOG_CAP 8   // one instruction makes at most 2 accesses; extra entries are dropped

/**
 * Accesses recorded since the caller last set count = 0, in execution order.
 * list:  recorded accesses, list[0..count-1] are valid
 * count: number of valid entries (never above MEM_LOG_CAP)
 */
typedef struct { MemAccess list[MEM_LOG_CAP]; int count; } MemLog;

// Makes mem_read/mem_write append every access that passes the width/range checks to *log.
// NULL turns logging off (the default). Failed accesses are never logged.
void mem_set_log(MemLog *log);

#endif