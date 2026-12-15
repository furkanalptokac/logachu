module.exports = {
  modulePathIgnorePatterns: ['<rootDir>/dist/'],
  coverageThreshold: {
    global: { statements: 85, branches: 80, functions: 75, lines: 85 },
  },
  preset: 'ts-jest',
  testEnvironment: 'node',
};
