import { execFile } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const JSON_START = '__STREAM_HARNESS_JSON_START__';
const JSON_END = '__STREAM_HARNESS_JSON_END__';

const CODAPI_URL = process.env.CODAPI_URL || 'https://api.codapi.org/v1/exec';
const WANDBOX_URL = process.env.WANDBOX_URL || 'https://wandbox.org/api/compile.json';

let cachedToolchain = null;
let probedLocal = false;

/**
 * Resolve a working local javac + java toolchain across JAVA_HOME, PATH, Homebrew, and macOS JVM dirs.
 * Returns null if no local JDK exists (e.g., on Vercel Serverless).
 */
export async function resolveJavaToolchain() {
  if (process.env.JAVA_RUNNER_MODE === 'remote') {
    return {
      mode: 'remote',
      javacPath: null,
      javaPath: null,
      version: 'OpenJDK 25 (Cloud)',
    };
  }

  if (probedLocal && cachedToolchain) return cachedToolchain;
  if (probedLocal && !cachedToolchain) {
    return {
      mode: 'remote',
      javacPath: null,
      javaPath: null,
      version: 'OpenJDK 25 (Cloud)',
    };
  }

  probedLocal = true;
  const candidates = [];

  if (process.env.JAVA_HOME) {
    candidates.push(path.join(process.env.JAVA_HOME, 'bin'));
  }

  candidates.push('');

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
        cachedToolchain = { mode: 'local', javacPath, javaPath, version: versionStr };
        return cachedToolchain;
      }
    } catch {
      // try next candidate
    }
  }

  return {
    mode: 'remote',
    javacPath: null,
    javaPath: null,
    version: 'OpenJDK 25 (Cloud)',
  };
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

    if (ch === '/' && next === '/') {
      i += 2;
      while (i < n && code[i] !== '\n') i++;
      continue;
    }

    if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(code[i] === '*' && code[i + 1] === '/')) {
        if (code[i] === '\n') out += '\n';
        i++;
      }
      i += 2;
      continue;
    }

    if (ch === '"' && next === '"' && code[i + 2] === '"') {
      i += 3;
      while (i < n && !(code[i] === '"' && code[i + 1] === '"' && code[i + 2] === '"')) {
        if (code[i] === '\n') out += '\n';
        i++;
      }
      i += 3;
      continue;
    }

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
 * Stream-Only Gate: Reject imperative `for (`, `while (`, or `do {` loops before compiling.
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

    case 'List<List<Integer>>': {
      if (!Array.isArray(value)) {
        throw new Error('Expected JSON 2D array for List<List<Integer>>');
      }
      if (value.length === 0) return 'new ArrayList<List<Integer>>()';
      const rows = value.map((row) => toJavaExpression(row, 'List<Integer>')).join(', ');
      return `new ArrayList<List<Integer>>(Arrays.asList(${rows}))`;
    }

    case 'List<List<String>>': {
      if (!Array.isArray(value)) {
        throw new Error('Expected JSON 2D array for List<List<String>>');
      }
      if (value.length === 0) return 'new ArrayList<List<String>>()';
      const rows = value.map((row) => toJavaExpression(row, 'List<String>')).join(', ');
      return `new ArrayList<List<String>>(Arrays.asList(${rows}))`;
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

function buildTestHarnessBody(harnessConfig, testCases, mainClassName = 'TestHarness') {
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

  return `public class ${mainClassName} {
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
}`;
}

function buildTestHarnessSource(harnessConfig, testCases) {
  return `import java.io.*;
import java.util.*;
import java.util.stream.*;

${buildTestHarnessBody(harnessConfig, testCases, 'TestHarness')}
`;
}

/**
 * Single-file Java bundle for remote cloud execution (Codapi / Wandbox).
 * Places `public class Main` (or `prog`) FIRST so JEP 330 single-file launcher (`java Main.java`)
 * always invokes its `main(String[] args)` entry point, and computes exact `lineOffset` for `Solution`.
 */
function buildSingleFileRemoteSource({ problem, userCode, testCases, mainClassName = 'Main' }) {
  const headerLines = [
    'import java.io.*;',
    'import java.util.*;',
    'import java.util.stream.*;',
    'import java.util.function.*;',
    'import java.math.*;',
    '',
  ];

  const harnessLines = buildTestHarnessBody(problem.harness_config, testCases, mainClassName).split('\n');

  const setupLines =
    problem.setup_code && problem.setup_code.trim().length > 0
      ? ['', problem.setup_code.trim()]
      : [];

  const hasClassDecl = /\bclass\s+Solution\b/.test(stripJavaCommentsAndStrings(userCode));
  const sanitizedUserCode = hasClassDecl
    ? userCode.replace(/\bpublic\s+class\s+Solution\b/, 'class Solution')
    : userCode;

  const prefix = [
    ...headerLines,
    ...harnessLines,
    ...setupLines,
    '',
    ...(hasClassDecl ? [] : ['class Solution {']),
  ];

  const lineOffset = prefix.length;
  const userLineCount = sanitizedUserCode.split('\n').length;

  const source = [
    ...prefix,
    sanitizedUserCode,
    ...(hasClassDecl ? [] : ['}']),
    '',
  ].join('\n');

  return { source, lineOffset, userLineCount };
}

function formatJavacErrors(stderr, tmpDir, lineOffset) {
  if (!stderr) return ['Compilation failed with unknown javac error.'];

  let normalized = stderr.trim();
  if (tmpDir) {
    normalized = normalized.replaceAll(tmpDir + path.sep, '').replaceAll(tmpDir, '');
  }

  const rawLines = normalized.split('\n');
  const formatted = [];

  for (const line of rawLines) {
    const solMatch = line.match(/^(?:Solution|Main|prog)\.java:(\d+):\s*(.*)$/i);
    if (solMatch) {
      const rawLineNum = Number(solMatch[1]);
      if (rawLineNum > lineOffset) {
        const userLine = Math.max(1, rawLineNum - lineOffset);
        formatted.push(`Line ${userLine}: ${solMatch[2]}`);
      } else {
        formatted.push(`Signature / Return Type Mismatch: ${solMatch[2]}`);
      }
    } else if (/^TestHarness\.java:\d+:/i.test(line)) {
      formatted.push(
        line.replace(/^TestHarness\.java:\d+:\s*/i, 'Signature / Return Type Mismatch: ')
      );
    } else if (line.trim().length > 0) {
      formatted.push(line);
    }
  }

  return formatted.length > 0 ? formatted : [normalized];
}

function parseHarnessStdout(stdout, stderr, executionTimeMs) {
  const startIdx = stdout.indexOf(JSON_START);
  const endIdx = stdout.indexOf(JSON_END);

  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    return {
      compiled: true,
      compilerErrors: [],
      runtimeError:
        (stderr || '').trim() ||
        'Test harness produced malformed output. Ensure your method does not call System.exit().',
      allPassed: false,
      executionTimeMs,
      results: [],
    };
  }

  const jsonPayload = stdout.slice(startIdx + JSON_START.length, endIdx).trim();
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
    runtimeError: firstCaseError || ((stderr || '').trim() ? stderr.trim() : null),
    allPassed,
    executionTimeMs,
    results,
  };
}

/**
 * Execute remotely via Codapi (OpenJDK 25, ~2.5s) with Wandbox (OpenJDK 21) fallback.
 */
async function executeRemoteJava({ problem, userCode, testCases }) {
  // Primary: Codapi (Main.java)
  const codapiBundle = buildSingleFileRemoteSource({
    problem,
    userCode,
    testCases,
    mainClassName: 'Main',
  });

  const startTime = Date.now();
  try {
    const res = await fetch(CODAPI_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sandbox: 'java',
        command: 'run',
        files: { '': codapiBundle.source },
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (res.ok) {
      const data = await res.json();
      const elapsed = Number(data.duration) || Date.now() - startTime;
      const stdout = data.stdout || '';
      const stderr = data.stderr || '';

      if (!data.ok && !stdout.includes(JSON_START)) {
        const isCompileError = /Main\.java:\d+:\s*error:/i.test(stderr) || /error:/i.test(stderr);
        if (isCompileError) {
          return {
            compiled: false,
            compilerErrors: formatJavacErrors(stderr, null, codapiBundle.lineOffset),
            runtimeError: null,
            allPassed: false,
            executionTimeMs: 0,
            results: [],
          };
        }
        return {
          compiled: true,
          compilerErrors: [],
          runtimeError: stderr.trim() || 'Remote execution failed or timed out.',
          allPassed: false,
          executionTimeMs: elapsed,
          results: [],
        };
      }

      return parseHarnessStdout(stdout, stderr, elapsed);
    }
  } catch (err) {
    console.warn(`[javaRunner] Codapi failed (${err.message}); falling back to Wandbox.`);
  }

  // Secondary fallback: Wandbox (OpenJDK 21, prog.java)
  const wandboxBundle = buildSingleFileRemoteSource({
    problem,
    userCode,
    testCases,
    mainClassName: 'prog',
  });

  const wbStart = Date.now();
  const wbRes = await fetch(WANDBOX_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      compiler: 'openjdk-jdk-21+35',
      code: wandboxBundle.source,
    }),
    signal: AbortSignal.timeout(25000),
  });

  if (!wbRes.ok) {
    throw new Error(`Remote Java execution service unavailable (HTTP ${wbRes.status}).`);
  }

  const wbData = await wbRes.json();
  const elapsed = Date.now() - wbStart;

  if (wbData.compiler_error && wbData.compiler_error.trim().length > 0 && !(wbData.program_output || '').includes(JSON_START)) {
    return {
      compiled: false,
      compilerErrors: formatJavacErrors(wbData.compiler_error, null, wandboxBundle.lineOffset),
      runtimeError: null,
      allPassed: false,
      executionTimeMs: 0,
      results: [],
    };
  }

  return parseHarnessStdout(wbData.program_output || '', wbData.program_error || '', elapsed);
}

/**
 * Execute locally via javac + java -Xmx128m in an isolated temp directory with 3s timeout.
 */
async function executeLocalJava({ toolchain, problem, userCode, testCases }) {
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
    return parseHarnessStdout(stdout, stderr, executionTimeMs);
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Banned-Operator Gate (for Interview Twist mode):
 * Rejects specified operator/collector names so the user proves fluency with alternative Stream APIs.
 */
export function checkBannedOperators(userCode, bannedOperators = []) {
  if (!Array.isArray(bannedOperators) || bannedOperators.length === 0) return [];
  const sanitized = stripJavaCommentsAndStrings(userCode || '');
  const lines = sanitized.split('\n');
  const violations = [];

  for (const op of bannedOperators) {
    const escaped = op.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const isWordOnly = /^[A-Za-z0-9_]+$/.test(op);
    const regex = isWordOnly ? new RegExp(`\\b${escaped}\\b`) : new RegExp(escaped);

    for (let idx = 0; idx < lines.length; idx++) {
      if (regex.test(lines[idx])) {
        violations.push(
          `Line ${idx + 1}: Interview Twist Constraint Violation — \`${op}\` is banned for this twist. Solve using an alternative Stream API operator.`
        );
      }
    }
  }

  return violations;
}

export async function executeJavaSolution({
  problem,
  userCode,
  testCases,
  bannedOperators = [],
  harnessConfig = null,
}) {
  // 1. Stream-Only Gate (reject imperative loops immediately)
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

  // 2. Banned-Operator Gate (for Interview Twist constraints)
  const bannedViolations = checkBannedOperators(userCode, bannedOperators);
  if (bannedViolations.length > 0) {
    return {
      compiled: false,
      compilerErrors: bannedViolations,
      runtimeError: null,
      allPassed: false,
      executionTimeMs: 0,
      results: [],
    };
  }

  const effectiveProblem = harnessConfig
    ? { ...problem, harness_config: harnessConfig }
    : problem;

  const toolchain = await resolveJavaToolchain();
  if (toolchain.mode === 'local') {
    return executeLocalJava({ toolchain, problem: effectiveProblem, userCode, testCases });
  }
  return executeRemoteJava({ problem: effectiveProblem, userCode, testCases });
}
