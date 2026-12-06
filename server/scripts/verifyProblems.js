/**
 * Verification harness: compiles and executes all 15 reference solutions
 * through javaRunner.js against all sample + hidden tests, and verifies
 * the Stream-Only Gate rejects imperative for/while loops.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildCustomTestCase,
  executeJavaSolution,
  resolveJavaToolchain,
} from '../services/javaRunner.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const problemsPath = path.resolve(__dirname, '..', 'data', 'problems.json');

async function main() {
  const jdk = await resolveJavaToolchain();
  console.log(`JDK detected: ${jdk.version} (${jdk.javacPath})\n`);

  const problems = JSON.parse(fs.readFileSync(problemsPath, 'utf-8'));
  let passedProblems = 0;
  let totalCases = 0;
  let passedCases = 0;

  // Verify Stream-Only Gate rejects for/while loops
  const gateCheck = await executeJavaSolution({
    problem: problems[0],
    userCode: `public static Map<Character, Long> charFrequency(String input) {
      Map<Character, Long> m = new LinkedHashMap<>();
      for (int i = 0; i < input.length(); i++) {
        m.merge(input.charAt(i), 1L, Long::sum);
      }
      return m;
    }`,
    testCases: problems[0].sample_tests,
  });

  if (gateCheck.compiled || !gateCheck.compilerErrors[0]?.includes('Stream-Only Gate')) {
    console.error('FAIL: Stream-Only Gate did not reject for-loop!');
    process.exit(1);
  }
  console.log('PASS: Stream-Only Gate correctly rejected imperative for-loop.');

  for (const problem of problems) {
    const allTests = [...problem.sample_tests, ...problem.hidden_tests];
    const custom = buildCustomTestCase(
      problem.harness_config.customInputExample,
      null,
      problem.harness_config
    );
    const res = await executeJavaSolution({
      problem,
      userCode: problem.reference_solution,
      testCases: [...allTests, custom],
    });

    totalCases += res.results.length;
    const countPassed = res.results.filter((r) => r.passed).length;
    passedCases += countPassed;

    if (res.compiled && res.allPassed) {
      passedProblems += 1;
      console.log(
        `PASS [${problem.category.padEnd(7)}] ${problem.id.padEnd(28)} (${countPassed}/${res.results.length} cases, ${res.executionTimeMs}ms)`
      );
    } else {
      console.error(`FAIL [${problem.category}] ${problem.id}`);
      if (res.compilerErrors.length) console.error('  Compiler:', res.compilerErrors);
      if (res.runtimeError) console.error('  Runtime:', res.runtimeError);
      for (const r of res.results.filter((x) => !x.passed)) {
        console.error(`  Case "${r.testCaseName}": expected=${r.expectedOutput} actual=${r.actualOutput}`);
      }
    }
  }

  console.log(`\nSummary: ${passedProblems}/${problems.length} problems passed (${passedCases}/${totalCases} test cases including custom inputs).`);
  if (passedProblems !== problems.length) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
