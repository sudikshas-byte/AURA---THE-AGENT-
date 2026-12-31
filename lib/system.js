import os from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export async function getGpuInfo() {
  try {
    const { stdout } = await execFileAsync(
      "nvidia-smi",
      [
        "--query-gpu=name,memory.used,memory.total,utilization.gpu,temperature.gpu",
        "--format=csv,noheader,nounits"
      ],
      { timeout: 3000 }
    );
    const line = (stdout || "").trim().split(/\r?\n/)[0];
    if (line) {
      const [name, memUsed, memTotal, util, temp] = line.split(",").map((s) => s.trim());
      const usedMb = Number(memUsed) || 0;
      const totalMb = Number(memTotal) || 1;
      return {
        available: true,
        vendor: "NVIDIA",
        name: name || "NVIDIA GPU",
        vramUsedMb: usedMb,
        vramTotalMb: totalMb,
        vramPct: Math.round((usedMb / totalMb) * 100),
        utilPct: Number(util) || 0,
        tempC: Number(temp) || 0
      };
    }
  } catch {
    // Non-NVIDIA or nvidia-smi unavailable
  }
  return {
    available: false,
    vendor: "",
    name: "Integrated / Unknown GPU",
    vramUsedMb: 0,
    vramTotalMb: 0,
    vramPct: 0,
    utilPct: 0,
    tempC: 0
  };
}

export async function getSystemSnapshot(db) {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;
  const cpus = os.cpus() || [];
  const uptimeSec = Math.floor(os.uptime());
  const days = Math.floor(uptimeSec / 86400);
  const hours = Math.floor((uptimeSec % 86400) / 3600);
  const mins = Math.floor((uptimeSec % 3600) / 60);
  const gpu = await getGpuInfo();

  return {
    hostname: os.hostname(),
    platform: `${os.platform()} ${os.release()}`,
    arch: os.arch(),
    cpuModel: cpus[0]?.model?.trim() || "CPU",
    cpuCores: cpus.length,
    gpu,
    memory: {
      totalGb: (totalMem / 1073741824).toFixed(1),
      usedGb: (usedMem / 1073741824).toFixed(1),
      freeGb: (freeMem / 1073741824).toFixed(1),
      usedPct: Math.round((usedMem / totalMem) * 100)
    },
    uptimeLabel: `${days > 0 ? days + "d " : ""}${hours}h ${mins}m`,
    nodeVersion: process.version,
    auraStats: {
      tasks: db.tasks.length,
      openTasks: db.tasks.filter((t) => !t.completed).length,
      notes: db.notes.length,
      memories: db.memories.length,
      messages: db.messages.length,
      events2027: Array.isArray(db.events2027) ? db.events2027.length : 0
    },
    checkedAt: new Date().toISOString()
  };
}
