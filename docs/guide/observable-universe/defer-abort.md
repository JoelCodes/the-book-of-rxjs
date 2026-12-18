# Bonus Build-it: `deferAbort`

One of the coolest things about RxJS is that there are tons of new patterns that show up, and instead of waiting for the library maintainers to get their act together, we can just make our own.  And one of the time-honoured practices of learning anything in the realm of Functional Programming is recreating the well-worn components.  So from time to time, we're gonna do the same.  We're going to take a general-purpose problem, and go step-by-step making our own tools.  And today, I'm making a new creation operator called `deferAbort`.

Our use case is this: there's a JavaScript API called the [AbortController API](https://developer.mozilla.org/en-US/docs/Web/API/AbortController).  It's a way of providing a signal to stop a process.

<RunRx>

```ts
const abortController = new AbortController();
const abortSignal = abortController.signal;

abortSignal.addEventListener('abort', () => { log('Signal Abort Event'); });

log('Is Signal Aborted?', abortSignal.aborted);

setTimeout(() => {
    log('About to abort');
    abortController.abort();
    log('Is Signal Aborted?', abortSignal.aborted);
}, 1000);
```

</RunRx>

There's more to the API, like how you can create an `AbortSignal` with a timeout or combine a few together, but that's neither here nor there.  Since this is native to JavaScript, there are a lot of different APIs, including other 3rd party APIs, that use this for their cancellation logic.  Here's a made-up example we'll be using that emits a number every second, counting up from 1.

<RunRx>

```ts
// Our gnarly, Rx-unfriendly, 3rd-party library code
async function *countUp(signal:AbortSignal):AsyncIterable<number>{
  let n = 0;
  while(!signal.aborted){
    yield ++n;
    await new Promise(r => setTimeout(r, 1000));
  }
  log('countUp completed!');
}

// Let's see it in action!
(async () => {
  // AbortSignal lets you create a signal on a timeout instead of using an AbortController.
  const abortIn3500Ms = AbortSignal.timeout(3500);
  abortIn3500Ms.addEventListener('abort', () => log('Abort Signal Fired'));
  
  
  for await (const num of countUp(abortIn3500Ms)){
    log(num);
  }
})();
```

</RunRx>

What I want is to be able to coerce these APIs into Observables, but that means I'll have to create and control an `AbortSignal` that fires when the Subscription ends.

## Let's get cracking!

What I want is to create a version of `defer` whose factory accepts an `AbortSignal` as a parameter and returns an `ObservableInput` like we discussed.  I'll start by writing my function signature.

```ts
function deferAbort<T>(factory: (signal:AbortSignal) => ObservableInput<T>):Observable<T> {
  /* TODO: fill this in */ 
}
```

We're going to use the setup and teardown of the Observable constructor, so let's fill that in.

```ts
function deferAbort<T>(factory: (signal:AbortSignal) => ObservableInput<T>) {
  return new Observable<T>((subscriber) => {
    /* TODO: fill this in */ 
  });
}
```

Let's assume there'll be some setup and some teardown.

```ts
function deferAbort<T>(factory: (signal:AbortSignal) => ObservableInput<T>) {
  return new Observable<T>((subscriber) => {
    /* Setup */
    
    /* Teardown */
     
  });
}
```

Well, if we map the logic of `AbortController` to Observables, we probably create an `AbortController` in the setup and call its `.abort()` method in the teardown.

```ts
function deferAbort<T>(factory: (signal:AbortSignal) => ObservableInput<T>) {
  return new Observable<T>((subscriber) => {
    /* Setup */
    const abortController = new AbortController();
    
    /* Teardown */
    return () => { abortController.abort(); }; 
  });
}
```

That's a good start.  Now let's get the signal out of there.

```ts
function deferAbort<T>(factory: (signal:AbortSignal) => ObservableInput<T>){
  return new Observable<T>((subscriber) => {
    /* Setup */
    const abortController = new AbortController();
    const abortSignal = abortController.signal;
    
    /* Teardown */
    return () => { abortController.abort(); }; 
  });
}
```

Now let's use the factory and our `AbortSignal` to create our `ObservableInput<T>`.

```ts
function deferAbort<T>(factory: (signal:AbortSignal) => ObservableInput<T>) {
  return new Observable<T>((subscriber) => {
    /* Setup */
    const abortController = new AbortController();
    const abortSignal = abortController.signal;
    const observableInput = factory(abortSignal);
    
    /* Teardown */
    return () => { abortController.abort(); }; 
  });
}
```

We can use `from` to coerce the `ObservableInput<T>` into a real `Observable<T>`...

```ts
function deferAbort<T>(factory: (signal:AbortSignal) => ObservableInput<T>) {
  return new Observable<T>((subscriber) => {
    /* Setup */
    const abortController = new AbortController();
    const abortSignal = abortController.signal;
    const observableInput = factory(abortSignal);
    const observable$ = from(observableInput);
    
    /* Teardown */
    return () => { abortController.abort(); }; 
  });
}
```

And then we can subscribe the `subscriber` to it.

```ts
function deferAbort<T>(factory: (signal:AbortSignal) => ObservableInput<T>) {
  return new Observable<T>((subscriber) => {
    /* Setup */
    const abortController = new AbortController();
    const abortSignal = abortController.signal;
    const observableInput = factory(abortSignal);
    const observable$ = from(observableInput);
    const subscription = observable$.subscribe(subscriber);
    
    /* Teardown */
    return () => { abortController.abort(); }; 
  });
}
```

We also need to return the Subscription as teardownLogic, so let's combine that with the abort.

```ts
function deferAbort<T>(factory: (signal:AbortSignal) => ObservableInput<T>) {
  return new Observable<T>((subscriber) => {
    /* Setup */
    const abortController = new AbortController();
    const abortSignal = abortController.signal;
    const observableInput = factory(abortSignal);
    const observable$ = from(observableInput);
    const subscription = observable$.subscribe(subscriber);
    
    /* Teardown */
    subscription.add(() => { abortController.abort(); });
    return subscription;
  });
}
```

Let's crunch a few of these back together.

```ts
function deferAbort<T>(factory: (signal:AbortSignal) => ObservableInput<T>) {
  return new Observable<T>((subscriber) => {
    /* Setup */
    const abortController = new AbortController();
    const subscription = from(factory(abortController.signal)).subscribe(subscriber);
    
    /* Teardown */
    subscription.add(() => { abortController.abort(); });
    return subscription;
  });
}
```

All that's left now is to see if it works!  Let's apply our `countUp` function into it, creating an Observable.  What we expect to see if it works is rolling through some numbers, then when we unsubscribe, we should eventually see the message that `'countUp completed'`.
 
<RunRxFiles height="12rem">

```ts
// @file count-up.ts
// Our gnarly, Rx-unfriendly, 3rd-party library code
export async function *countUp(signal:AbortSignal):AsyncIterable<number>{
  let n = 0;
  while(!signal.aborted){
    yield ++n;
    await new Promise(r => setTimeout(r, 1000));
  }
  log('countUp completed!');
}
```

```ts
// @file defer-abort.ts
import { Observable, from } from 'rxjs';
import type { ObservableInput } from 'rxjs';

export function deferAbort<T>(factory: (signal:AbortSignal) => ObservableInput<T>):Observable<T> {
  return new Observable<T>((subscriber) => {
    /* Setup */
    const abortController = new AbortController();
    const subscription = from(factory(abortController.signal)).subscribe(subscriber);
    
    /* Teardown */
    subscription.add(() => { abortController.abort(); });
    return subscription;
  });
}
```

```ts
// @file main.ts
import { countUp } from './count-up';
import { deferAbort } from './defer-abort';

// Now ready to fit into our Rx flow!
const countUp$ = deferAbort(countUp);

const sub = subscribe(countUp$);

setTimeout(() => {
  sub.unsubscribe();
  log('Unsubscribing');
}, 3500);
```

</RunRxFiles>

