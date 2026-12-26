import { expect, it } from 'vitest';
import { MODULES } from './modules.generated.js';

it('changes the Lambda function one step at a time (AWS answers 409 to parallel changes)', () => {
  const tf = MODULES['aws-starter'] ?? '';
  const block = (name: string) =>
    tf.split(`resource "aws_lambda_permission" "${name}" {`)[1]?.split('\n}')[0];
  expect(block('url')).toMatch(/depends_on\s*=\s*\[aws_lambda_function_url\.app\]/);
  expect(block('invoke')).toMatch(/depends_on\s*=\s*\[aws_lambda_permission\.url\]/);
});
