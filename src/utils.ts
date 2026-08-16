/**
 * Self-Healing Agent Recovery - Utility functions
 * Helper functions for common operations, validation, and formatting.
 */

/**
 * Validates agent ID format
 */
export function validateAgentId(agentId: string): boolean {
  return /^[a-zA-Z0-9_-]+$/.test(agentId) && agentId.length >= 3;
}

/**
 * Validates coordinator ID format
 */
export function validateCoordinatorId(coordId: string): boolean {
  return /^[a-zA-Z0-9_-]+$/.test(coordId) && coordId.length >= 3;
}

/**
 * Calculates health score based on multiple factors
 */
export function calculateHealthScore(
  metrics: {
    cpuUsage: number;
    memoryUsage: number;
    errorRate: number;
    responseTime: number;
    taskSuccessRate: number;
    uptime: number;
  },
  weights?: {
    cpuUsage: number;
    memoryUsage: number;
    errorRate: number;
    responseTime: number;
    taskSuccessRate: number;
  }
): number {
  const defaultWeights: { [key: string]: number } = {
    cpuUsage: 0.25,
    memoryUsage: 0.25,
    errorRate: 0.2,
    responseTime: 0.15,
    taskSuccessRate: 0.15,
  };
  
  const w = weights || defaultWeights;
  
  // Normalize metrics (0-1 scale, lower is better for most)
  const normalized = {
    cpuUsage: Math.min(1, metrics.cpuUsage / 100),
    memoryUsage: Math.min(1, metrics.memoryUsage / 100),
    errorRate: Math.min(1, metrics.errorRate),
    responseTime: Math.min(1, metrics.responseTime / 1000), // Assuming ms
    taskSuccessRate: 1 - Math.min(1, metrics.taskSuccessRate), // Invert for scoring
  };
  
  // Calculate weighted score (lower is worse)
  const score = 
    (1 - normalized.cpuUsage) * w.cpuUsage +
    (1 - normalized.memoryUsage) * w.memoryUsage +
    (1 - normalized.errorRate) * w.errorRate +
    (1 - normalized.responseTime) * w.responseTime +
    normalized.taskSuccessRate * w.taskSuccessRate;
  
  return Math.max(0, Math.min(1, score));
}

/**
 * Formats milliseconds into human-readable duration
 */
export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60 * 1000) return `${Math.round(ms / 1000)}s`;
  if (ms < 60 * 60 * 1000) return `${Math.round(ms / (60 * 1000))}m`;
  if (ms < 24 * 60 * 60 * 1000) return `${Math.round(ms / (60 * 60 * 1000))}h`;
  return `${Math.round(ms / (24 * 60 * 60 * 1000))}d`;
}

/**
 * Retries an operation with exponential backoff
 */
export async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  maxAttempts: number = 3,
  baseDelay: number = 1000,
  maxDelay: number = 30000
): Promise<T> {
  let lastError: Error;
  
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error as Error;
      if (attempt === maxAttempts - 1) break;
      
      const delay = Math.min(baseDelay * Math.pow(2, attempt), maxDelay);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  
  throw lastError;
}

/**
 * Debounces a function call
 */
export function debounce<T extends (...args: any[]) => any>(
  fn: T,
  wait: number
): (...args: Parameters<T>) => void {
  let timeout: NodeJS.Timeout;
  
  return function(this: any, ...args: Parameters<T>) {
    clearTimeout(timeout);
    timeout = setTimeout(() => fn.apply(this, args), wait);
  };
}

/**
 * Throttles a function call
 */
export function throttle<T extends (...args: any[]) => any>(
  fn: T,
  limit: number
): (...args: Parameters<T>) => void {
  let inThrottle: boolean;
  let lastCall: number;
  
  return function(this: any, ...args: Parameters<T>) {
    const now = Date.now();
    if (!inThrottle) {
      fn.apply(this, args);
      inThrottle = true;
      setTimeout(() => inThrottle = false, limit);
    }
  };
}

/**
 * Deep clones an object
 */
export function deepClone<T>(obj: T): T {
  if (obj === null || typeof obj !== 'object') return obj;
  
  if (Array.isArray(obj)) {
    return obj.map(item => deepClone(item)) as unknown as T;
  }
  
  const clone = {} as { [key: string]: any };
  for (const key in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      clone[key] = deepClone((obj as any)[key]);
    }
  }
  
  return clone as T;
}

/**
 * Merges two objects deeply
 */
export function deepMerge<T extends object, U extends object>(
  target: T,
  source: U
): T & U {
  const output = { ...target } as any;
  
  if (isObject(target) && isObject(source)) {
    Object.keys(source).forEach(key => {
      if (isObject(source[key])) {
        if (!(key in target)) {
          Object.assign(output, { [key]: source[key] });
        } else {
          output[key] = deepMerge(target[key] as object, source[key] as object);
        }
      } else {
        Object.assign(output, { [key]: source[key] });
      }
    });
  }
  
  return output as T & U;
}

function isObject(item: any): boolean {
  return item && typeof item === 'object' && !Array.isArray(item);
}

/**
 * Generates a UUID v4
 */
export function generateUuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

/**
 * Sleeps for specified milliseconds
 */
export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Creates a circuit breaker
 */
export class CircuitBreaker {
  private state: 'closed' | 'open' | 'half-open' = 'closed';
  private failureCount: number = 0;
  private lastFailureTime: number = 0;
  private readonly failureThreshold: number;
  private readonly timeout: number;
  private readonly recoveryTimeout: number;
  
  constructor(
    failureThreshold: number = 5,
    timeout: number = 60,
    recoveryTimeout: number = 300
  ) {
    this.failureThreshold = failureThreshold;
    this.timeout = timeout * 1000; // Convert to ms
    this.recoveryTimeout = recoveryTimeout * 1000; // Convert to ms
  }
  
  async call<T>(fn: () => Promise<T>): Promise<T> {
    if (this.state === 'open') {
      if (Date.now() - this.lastFailureTime > this.recoveryTimeout) {
        this.state = 'half-open';
      } else {
        throw new Error('Circuit breaker is OPEN');
      }
    }
    
    try {
      const result = await fn();
      this.onSuccess();
      return result;
    } catch (error) {
      this.onFailure();
      throw error;
    }
  }
  
  private onSuccess(): void {
    this.failureCount = 0;
    this.state = 'closed';
  }
  
  private onFailure(): void {
    this.failureCount++;
    this.lastFailureTime = Date.now();
    if (this.failureCount >= this.failureThreshold) {
      this.state = 'open';
    }
  }
  
  getState(): 'closed' | 'open' | 'half-open' {
    return this.state;
  }
}