/**
 * Verification harness: compiles and executes all 25 base solutions AND all 25
 * mandatory Interview Twist solutions through javaRunner.js against all tests,
 * and verifies both the Stream-Only Gate and Banned-Operator Gate reject violations.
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
  console.log(`JDK detected: ${jdk.version} (${jdk.javacPath || 'remote'})\n`);

  const problems = JSON.parse(fs.readFileSync(problemsPath, 'utf-8'));
  let passedBase = 0;
  let passedTwists = 0;
  let totalCases = 0;
  let passedCases = 0;

  // 1. Verify Stream-Only Gate rejects for-loop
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
  console.log('PASS: Stream-Only Gate rejected imperative for-loop.');

  // 2. Verify Banned-Operator Gate rejects `groupingBy` on char-frequency twist
  const bannedCheck = await executeJavaSolution({
    problem: problems[0],
    userCode: problems[0].reference_solution,
    testCases: problems[0].twist.sample_tests,
    bannedOperators: problems[0].twist.banned_operators,
  });

  if (bannedCheck.compiled || !bannedCheck.compilerErrors[0]?.includes('Interview Twist Constraint Violation')) {
    console.error('FAIL: Banned-Operator Gate did not reject groupingBy!');
    process.exit(1);
  }
  console.log('PASS: Banned-Operator Gate rejected banned `groupingBy` on Twist.');

  for (const problem of problems) {
    // Verify Base
    const baseTests = [...problem.sample_tests, ...problem.hidden_tests];
    const custom = buildCustomTestCase(
      problem.harness_config.customInputExample,
      null,
      problem.harness_config
    );
    const baseRes = await executeJavaSolution({
      problem,
      userCode: problem.reference_solution,
      testCases: [...baseTests, custom],
    });

    totalCases += baseRes.results.length;
    const baseCount = baseRes.results.filter((r) => r.passed).length;
    passedCases += baseCount;

    if (baseRes.compiled && baseRes.allPassed) {
      passedBase += 1;
    } else {
      console.error(`FAIL [BASE] ${problem.id}`);
      if (baseRes.compilerErrors.length) console.error('  Compiler:', baseRes.compilerErrors);
      if (baseRes.runtimeError) console.error('  Runtime:', baseRes.runtimeError);
      for (const r of baseRes.results.filter((x) => !x.passed)) {
        console.error(`  Case "${r.testCaseName}": expected=${r.expectedOutput} actual=${r.actualOutput}`);
      }
    }

    // Verify Twist
    const twist = problem.twist;
    const twistTests = [...twist.sample_tests, ...twist.hidden_tests];
    const twistHarness = {
      ...problem.harness_config,
      orderSensitive: twist.orderSensitive ?? problem.harness_config.orderSensitive,
    };
    const twistRes = await executeJavaSolution({
      problem,
      userCode: twist.reference_solution,
      testCases: twistTests,
      bannedOperators: twist.banned_operators || [],
      harnessConfig: twistHarness,
    });

    totalCases += twistRes.results.length;
    const twistCount = twistRes.results.filter((r) => r.passed).length;
    passedCases += twistCount;

    if (twistRes.compiled && twistRes.allPassed) {
      passedTwists += 1;
      console.log(
        `PASS [${problem.category.padEnd(7)}] ${problem.id.padEnd(28)} base(${baseCount}/${baseRes.results.length}) + twist(${twistCount}/${twistRes.results.length})`
      );
    } else {
      console.error(`FAIL [TWIST] ${problem.id}`);
      if (twistRes.compilerErrors.length) console.error('  Compiler:', twistRes.compilerErrors);
      if (twistRes.runtimeError) console.error('  Runtime:', twistRes.runtimeError);
      for (const r of twistRes.results.filter((x) => !x.passed)) {
        console.error(`  Case "${r.testCaseName}": expected=${r.expectedOutput} actual=${r.actualOutput}`);
      }
    }
  }

  console.log(
    `\nSummary: Base ${passedBase}/${problems.length}, Twists ${passedTwists}/${problems.length} (${passedCases}/${totalCases} total test executions passed).`
  );
  if (passedBase !== problems.length || passedTwists !== problems.length) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
