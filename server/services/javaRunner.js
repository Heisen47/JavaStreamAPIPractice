import { execFile } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const JSON_START = '__STREAM_HARNESS_JSON_START__';
const JSON_END = '__STREAM_HARNESS_JSON_END__';

let cachedToolchain = null;

/**
 * Resolve a working javac + java toolchain across JAVA_HOME, PATH, Homebrew, and macOS JVM dirs.
 */
export async function resolveJavaToolchain() {
  if (cachedToolchain) return cachedToolchain;

  const candidates = [];

  if (process.env.JAVA_HOME) {
    candidates.push(path.join(process.env.JAVA_HOME, 'bin'));
  }

  // Standard PATH lookup
  candidates.push('');

  // Common Homebrew & macOS/Linux JDK locations
  const extraDirs = [
    '/opt/homebrew/opt/openjdk@21/bin',
    '/opt/homebrew/opt/openjdk/bin',
    '/opt/homebrew/opt/openjdk@24/bin',
    '/opt/homebrew/opt/openjdk@17/bin',
    '/usr/local/opt/openjdk@21/bin',
    '/usr/local/opt/openjdk/bin',
    '/usr/lib/jvm/java-21-openjdk-amd64/bin',
    '/usr/lib/jvm/java-21-openjdk-arm64/bin',
    '/usr/lib/jvm/default-java/bin',
  ];

  // Dynamically scan macOS /Library/Java/JavaVirtualMachines if present
  try {
    const jvmRoot = '/Library/Java/JavaVirtualMachines';
    if (fs.existsSync(jvmRoot)) {
      for (const entry of fs.readdirSync(jvmRoot)) {
        extraDirs.push(path.join(jvmRoot, entry, 'Contents', 'Home', 'bin'));
      }
    }
  } catch {
    // ignore scan errors
  }

  candidates.push(...extraDirs);

  for (const dir of candidates) {
    const javacPath = dir ? path.join(dir, 'javac') : 'javac';
    const javaPath = dir ? path.join(dir, 'java') : 'java';

    if (dir && (!fs.existsSync(javacPath) || !fs.existsSync(javaPath))) {
      continue;
    }

    try {
      const { stdout, stderr } = await execFileAsync(javacPath, ['-version'], { timeout: 4000 });
      const versionStr = (stdout || stderr || '').trim();
      if (versionStr) {
        cachedToolchain = { javacPath, javaPath, version: versionStr };
        return cachedToolchain;
      }
    } catch {
      // try next candidate
    }
  }

  throw new Error(
    'JDK not found. Install JDK 21+ (e.g., `brew install openjdk@21`) or set JAVA_HOME.'
  );
}

/**
 * Strip Java comments and string/char literals while preserving newlines for accurate line numbers.
 */
function stripJavaCommentsAndStrings(code) {
  let out = '';
  let i = 0;
  const n = code.length;

  while (i < n) {
    const ch = code[i];
    const next = code[i + 1];

    // Single-line comment
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < n && code[i] !== '\n') i++;
      continue;
    }

    // Multi-line comment
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(code[i] === '*' && code[i + 1] === '/')) {
        if (code[i] === '\n') out += '\n';
        i++;
      }
      i += 2;
      continue;
    }

    // Text block """..."""
    if (ch === '"' && next === '"' && code[i + 2] === '"') {
      i += 3;
      while (i < n && !(code[i] === '"' && code[i + 1] === '"' && code[i + 2] === '"')) {
        if (code[i] === '\n') out += '\n';
        i++;
      }
      i += 3;
      continue;
    }

    // Double-quoted string literal
    if (ch === '"') {
      i++;
      while (i < n && code[i] !== '"') {
        if (code[i] === '\\' && i + 1 < n) {
          i += 2;
        } else {
          if (code[i] === '\n') out += '\n';
          i++;
        }
      }
      i++;
      continue;
    }

    // Char literal
    if (ch === "'") {
      i++;
      while (i < n && code[i] !== "'") {
        if (code[i] === '\\' && i + 1 < n) {
          i += 2;
        } else {
          i++;
        }
      }
      i++;
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}

/**
 * Stream-Only Gate: Reject imperative `for (`, `while (`, or `do {` loops before invoking javac.
 */
export function checkStreamOnlyGate(userCode) {
  const sanitized = stripJavaCommentsAndStrings(userCode || '');
  const lines = sanitized.split('\n');
  const violations = [];

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    const loopMatch = line.match(/\b(for|while)\s*\(/);
    if (loopMatch) {
      violations.push(
        `Line ${idx + 1}: Stream-Only Gate Violation — Imperative \`${loopMatch[1]} (\` loop detected. Solve this drill using the Java Stream API.`
      );
    }
    if (/\bdo\s*\{/.test(line)) {
      violations.push(
        `Line ${idx + 1}: Stream-Only Gate Violation — Imperative \`do { ... } while\` loop detected. Solve this drill using the Java Stream API.`
      );
    }
  }

  return violations;
}

function escapeJavaString(str) {
  return String(str)
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t');
}

function toJavaExpression(value, paramType) {
  if (value === null || value === undefined) {
    return 'null';
  }

  switch (paramType) {
    case 'String':
      if (typeof value !== 'string') {
        throw new Error(`Expected String value, received ${typeof value}`);
      }
      return `"${escapeJavaString(value)}"`;

    case 'int':
      if (typeof value !== 'number' || !Number.isInteger(value)) {
        throw new Error(`Expected integer value, received ${JSON.stringify(value)}`);
      }
      return String(value);

    case 'double':
      if (typeof value !== 'number' || Number.isNaN(value)) {
        throw new Error(`Expected numeric value, received ${JSON.stringify(value)}`);
      }
      return `${value}d`;

    case 'List<String>': {
      if (!Array.isArray(value)) {
        throw new Error('Expected JSON array for List<String>');
      }
      if (value.length === 0) return 'new ArrayList<String>()';
      const elems = value.map((v) => toJavaExpression(v, 'String')).join(', ');
      return `new ArrayList<String>(Arrays.asList(${elems}))`;
    }

    case 'List<Integer>': {
      if (!Array.isArray(value)) {
        throw new Error('Expected JSON array for List<Integer>');
      }
      if (value.length === 0) return 'new ArrayList<Integer>()';
      const elems = value.map((v) => toJavaExpression(v, 'int')).join(', ');
      return `new ArrayList<Integer>(Arrays.asList(${elems}))`;
    }

    case 'List<Employee>': {
      if (!Array.isArray(value)) {
        throw new Error('Expected JSON array of Employee objects for List<Employee>');
      }
      if (value.length === 0) return 'new ArrayList<Employee>()';
      const elems = value
        .map((emp) => {
          if (!emp || typeof emp !== 'object') {
            throw new Error('Each Employee entry must be an object with name, department, salary, skills');
          }
          const name = toJavaExpression(emp.name ?? '', 'String');
          const dept = toJavaExpression(emp.department ?? '', 'String');
          const salary = toJavaExpression(Number(emp.salary ?? 0), 'double');
          const skills = toJavaExpression(Array.isArray(emp.skills) ? emp.skills : [], 'List<String>');
          return `new Employee(${name}, ${dept}, ${salary}, ${skills})`;
        })
        .join(', ');
      return `new ArrayList<Employee>(Arrays.asList(${elems}))`;
    }

    case 'List<Order>': {
      if (!Array.isArray(value)) {
        throw new Error('Expected JSON array of Order objects for List<Order>');
      }
      if (value.length === 0) return 'new ArrayList<Order>()';
      const elems = value
        .map((ord) => {
          if (!ord || typeof ord !== 'object') {
            throw new Error('Each Order entry must be an object with id, customer, items, total');
          }
          const id = toJavaExpression(ord.id ?? '', 'String');
          const customer = toJavaExpression(ord.customer ?? '', 'String');
          const items = toJavaExpression(Array.isArray(ord.items) ? ord.items : [], 'List<String>');
          const total = toJavaExpression(Number(ord.total ?? 0), 'double');
          return `new Order(${id}, ${customer}, ${items}, ${total})`;
        })
        .join(', ');
      return `new ArrayList<Order>(Arrays.asList(${elems}))`;
    }

    default:
      throw new Error(`Unsupported parameter type: ${paramType}`);
  }
}

/**
 * Parse ad-hoc user JSON input into a test case matching the problem's paramTypes.
 */
export function buildCustomTestCase(customInputRaw, customExpectedRaw, harnessConfig) {
  let parsed;
  try {
    parsed = JSON.parse(customInputRaw);
  } catch (err) {
    throw new Error(`Custom input must be valid JSON: ${err.message}`);
  }

  const { paramTypes } = harnessConfig;
  let args;
  if (paramTypes.length === 1) {
    args = [parsed];
  } else {
    if (!Array.isArray(parsed) || parsed.length !== paramTypes.length) {
      throw new Error(
        `This method expects ${paramTypes.length} arguments (${paramTypes.join(', ')}). Provide a JSON array of length ${paramTypes.length}.`
      );
    }
    args = parsed;
  }

  // Validate Java codegen eagerly so invalid shapes return a clean error
  args.forEach((arg, idx) => toJavaExpression(arg, paramTypes[idx]));

  const hasExpected = typeof customExpectedRaw === 'string' && customExpectedRaw.trim().length > 0;

  return {
    name: 'Custom Input',
    inputDisplay: customInputRaw.trim(),
    input: args,
    expectedDisplay: hasExpected ? customExpectedRaw.trim() : null,
    isCustom: true,
  };
}

function buildSolutionSource(userCode) {
  const imports = [
    'import java.util.*;',
    'import java.util.stream.*;',
    'import java.util.function.*;',
    'import java.math.*;',
    '',
  ];

  const hasClassDecl = /\bclass\s+Solution\b/.test(stripJavaCommentsAndStrings(userCode));
  if (hasClassDecl) {
    return {
      source: `${imports.join('\n')}\n${userCode}\n`,
      lineOffset: imports.length,
    };
  }

  return {
    source: `${imports.join('\n')}\npublic class Solution {\n${userCode}\n}\n`,
    lineOffset: imports.length + 1,
  };
}

function buildModelsSource(setupCode) {
  return [
    'import java.util.*;',
    'import java.util.stream.*;',
    'import java.util.function.*;',
    '',
    setupCode,
    '',
  ].join('\n');
}

function buildTestHarnessSource(harnessConfig, testCases) {
  const { methodName, paramTypes, orderSensitive = true } = harnessConfig;

  const caseBlocks = testCases
    .map((tc, index) => {
      const argExprs = tc.input.map((val, i) => toJavaExpression(val, paramTypes[i])).join(', ');
      const nameLit = `"${escapeJavaString(tc.name)}"`;
      const inputDispLit = `"${escapeJavaString(tc.inputDisplay)}"`;
      const expectedLit =
        tc.expectedDisplay !== null && tc.expectedDisplay !== undefined
          ? `"${escapeJavaString(tc.expectedDisplay)}"`
          : 'null';

      return `
        // Test Case ${index + 1}
        {
            String testName = ${nameLit};
            String inputDisplay = ${inputDispLit};
            String expected = ${expectedLit};
            String actual = "";
            boolean passed = false;
            String caseError = null;
            PrintStream prevOut = System.out;
            ByteArrayOutputStream sink = new ByteArrayOutputStream();
            try {
                System.setOut(new PrintStream(sink, true, "UTF-8"));
                Object result = Solution.${methodName}(${argExprs});
                actual = toCanonicalString(result, ${orderSensitive ? 'true' : 'false'});
                passed = (expected == null) ? true : expected.equals(actual);
            } catch (Throwable t) {
                Throwable root = t.getCause() != null ? t.getCause() : t;
                String msg = root.getMessage() != null ? root.getMessage() : "";
                caseError = root.getClass().getSimpleName() + (msg.isEmpty() ? "" : ": " + msg);
                actual = "Runtime Error: " + caseError;
                passed = false;
            } finally {
                System.setOut(prevOut);
            }
            if (!first) json.append(",");
            first = false;
            json.append("{")
                .append("\\"testCaseName\\":\\"").append(jsonEscape(testName)).append("\\",")
                .append("\\"inputDisplay\\":\\"").append(jsonEscape(inputDisplay)).append("\\",")
                .append("\\"expectedOutput\\":").append(expected == null ? "\\"N/A (Custom Run)\\"" : "\\"" + jsonEscape(expected) + "\\"").append(",")
                .append("\\"actualOutput\\":\\"").append(jsonEscape(actual)).append("\\",")
                .append("\\"passed\\":").append(passed).append(",")
                .append("\\"error\\":").append(caseError == null ? "null" : "\\"" + jsonEscape(caseError) + "\\"")
                .append("}");
        }`;
    })
    .join('\n');

  return `import java.io.*;
import java.util.*;
import java.util.stream.*;

public class TestHarness {
    private static String toCanonicalString(Object val, boolean orderSensitive) {
        if (val == null) return "null";
        if (val instanceof Optional<?> opt) {
            return opt.isPresent()
                ? "Optional[" + toCanonicalString(opt.get(), orderSensitive) + "]"
                : "Optional.empty";
        }
        if (val instanceof Double || val instanceof Float) {
            double d = ((Number) val).doubleValue();
            if (Math.abs(d) < 1e-9) d = 0.0;
            return String.format(Locale.US, "%.2f", d);
        }
        if (val instanceof Map<?, ?> map) {
            List<Map.Entry<?, ?>> entries = new ArrayList<>(map.entrySet());
            if (!orderSensitive) {
                entries.sort(Comparator.comparing(e -> String.valueOf(e.getKey())));
            }
            StringBuilder sb = new StringBuilder("{");
            boolean firstEntry = true;
            for (Map.Entry<?, ?> entry : entries) {
                if (!firstEntry) sb.append(", ");
                firstEntry = false;
                sb.append(toCanonicalString(entry.getKey(), orderSensitive))
                  .append("=")
                  .append(toCanonicalString(entry.getValue(), orderSensitive));
            }
            sb.append("}");
            return sb.toString();
        }
        if (val instanceof Collection<?> col) {
            List<String> items = new ArrayList<>();
            for (Object item : col) {
                items.add(toCanonicalString(item, orderSensitive));
            }
            if (!orderSensitive && val instanceof Set<?>) {
                Collections.sort(items);
            }
            return "[" + String.join(", ", items) + "]";
        }
        return String.valueOf(val);
    }

    private static String jsonEscape(String s) {
        if (s == null) return "";
        StringBuilder sb = new StringBuilder(s.length() + 16);
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '\\\\' -> sb.append("\\\\\\\\");
                case '"' -> sb.append("\\\\\\"");
                case '\\n' -> sb.append("\\\\n");
                case '\\r' -> sb.append("\\\\r");
                case '\\t' -> sb.append("\\\\t");
                default -> {
                    if (c < 0x20) {
                        sb.append(String.format("\\\\u%04x", (int) c));
                    } else {
                        sb.append(c);
                    }
                }
            }
        }
        return sb.toString();
    }

    public static void main(String[] args) {
        StringBuilder json = new StringBuilder();
        json.append("[");
        boolean first = true;
        ${caseBlocks}
        json.append("]");
        System.out.println("${JSON_START}");
        System.out.println(json.toString());
        System.out.println("${JSON_END}");
    }
}
`;
}

function formatJavacErrors(stderr, tmpDir, lineOffset) {
  if (!stderr) return ['Compilation failed with unknown javac error.'];

  const normalized = stderr
    .replaceAll(tmpDir + path.sep, '')
    .replaceAll(tmpDir, '')
    .trim();

  const rawLines = normalized.split('\n');
  const formatted = [];

  for (const line of rawLines) {
    const match = line.match(/^Solution\.java:(\d+):\s*(.*)$/);
    if (match) {
      const rawLineNum = Number(match[1]);
      const userLine = Math.max(1, rawLineNum - lineOffset);
      formatted.push(`Line ${userLine}: ${match[2]}`);
    } else if (/^TestHarness\.java:\d+:/.test(line)) {
      formatted.push(
        line.replace(
          /^TestHarness\.java:\d+:\s*/,
          'Signature / Return Type Mismatch: '
        )
      );
    } else if (line.trim().length > 0) {
      formatted.push(line);
    }
  }

  return formatted.length > 0 ? formatted : [normalized];
}

/**
 * Compile and execute user's Java Stream solution in an isolated temp directory.
 *
 * @param {object} params
 * @param {object} params.problem Hydrated problem object from SQLite
 * @param {string} params.userCode User's Java code from Monaco Editor
 * @param {Array} params.testCases Array of test case objects to execute
 * @returns {Promise<{
 *   compiled: boolean,
 *   compilerErrors: string[],
 *   runtimeError: string | null,
 *   allPassed: boolean,
 *   executionTimeMs: number,
 *   results: Array<{
 *     testCaseName: string,
 *     inputDisplay: string,
 *     expectedOutput: string,
 *     actualOutput: string,
 *     passed: boolean
 *   }>
 * }>}
 */
export async function executeJavaSolution({ problem, userCode, testCases }) {
  // 1. Stream-Only Gate (reject imperative loops before touching javac)
  const gateViolations = checkStreamOnlyGate(userCode);
  if (gateViolations.length > 0) {
    return {
      compiled: false,
      compilerErrors: gateViolations,
      runtimeError: null,
      allPassed: false,
      executionTimeMs: 0,
      results: [],
    };
  }

  const toolchain = await resolveJavaToolchain();
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'java-stream-drill-'));

  try {
    const sourceFiles = [];

    if (problem.setup_code && problem.setup_code.trim().length > 0) {
      const modelsPath = path.join(tmpDir, 'Models.java');
      await fsp.writeFile(modelsPath, buildModelsSource(problem.setup_code), 'utf-8');
      sourceFiles.push(modelsPath);
    }

    const { source: solutionSrc, lineOffset } = buildSolutionSource(userCode);
    const solutionPath = path.join(tmpDir, 'Solution.java');
    await fsp.writeFile(solutionPath, solutionSrc, 'utf-8');
    sourceFiles.push(solutionPath);

    const harnessSrc = buildTestHarnessSource(problem.harness_config, testCases);
    const harnessPath = path.join(tmpDir, 'TestHarness.java');
    await fsp.writeFile(harnessPath, harnessSrc, 'utf-8');
    sourceFiles.push(harnessPath);

    // 2. Compile via javac
    try {
      await execFileAsync(
        toolchain.javacPath,
        ['-encoding', 'UTF-8', '-d', tmpDir, ...sourceFiles],
        {
          timeout: 10000,
          maxBuffer: 1024 * 1024,
        }
      );
    } catch (compileErr) {
      const compilerErrors = formatJavacErrors(
        compileErr.stderr || compileErr.message,
        tmpDir,
        lineOffset
      );
      return {
        compiled: false,
        compilerErrors,
        runtimeError: null,
        allPassed: false,
        executionTimeMs: 0,
        results: [],
      };
    }

    // 3. Execute via java -Xmx128m with strict 3-second timeout
    const startTime = Date.now();
    let stdout = '';
    let stderr = '';

    try {
      const execResult = await execFileAsync(
        toolchain.javaPath,
        ['-Xmx128m', '-cp', tmpDir, 'TestHarness'],
        {
          timeout: 3000,
          killSignal: 'SIGKILL',
          maxBuffer: 1024 * 1024,
        }
      );
      stdout = execResult.stdout || '';
      stderr = execResult.stderr || '';
    } catch (runErr) {
      const executionTimeMs = Date.now() - startTime;
      const timedOut =
        runErr.killed ||
        runErr.signal === 'SIGKILL' ||
        runErr.code === 'ETIMEDOUT';

      return {
        compiled: true,
        compilerErrors: [],
        runtimeError: timedOut
          ? 'Execution timed out (strict 3000ms limit exceeded). Check for infinite streams or excessive work.'
          : (runErr.stderr || runErr.message || 'JVM exited unexpectedly.').trim(),
        allPassed: false,
        executionTimeMs,
        results: [],
      };
    }

    const executionTimeMs = Date.now() - startTime;

    // 4. Parse structured JSON emitted by TestHarness
    const startIdx = stdout.indexOf(JSON_START);
    const endIdx = stdout.indexOf(JSON_END);

    if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
      return {
        compiled: true,
        compilerErrors: [],
        runtimeError:
          stderr.trim() ||
          'Test harness produced malformed output. Ensure your method does not call System.exit().',
        allPassed: false,
        executionTimeMs,
        results: [],
      };
    }

    const jsonPayload = stdout
      .slice(startIdx + JSON_START.length, endIdx)
      .trim();

    const parsedResults = JSON.parse(jsonPayload);
    const firstCaseError = parsedResults.find((r) => r.error)?.error || null;

    const results = parsedResults.map((r) => ({
      testCaseName: r.testCaseName,
      inputDisplay: r.inputDisplay,
      expectedOutput: r.expectedOutput,
      actualOutput: r.actualOutput,
      passed: Boolean(r.passed),
    }));

    const allPassed = results.length > 0 && results.every((r) => r.passed);

    return {
      compiled: true,
      compilerErrors: [],
      runtimeError: firstCaseError || (stderr.trim() ? stderr.trim() : null),
      allPassed,
      executionTimeMs,
      results,
    };
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}
