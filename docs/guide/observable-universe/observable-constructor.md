# The Observable Constructor

::: info Draft in progress
This page is a stub. Related archived draft: [How To Make An Observable](/archived/guide/how-to-make-an-observable).
:::

I introduced the Observable constructor in the last chapter, but creating new Observables is an important skill, so let's practice with it.

For those of you unfamiliar with "Classical" Object-Oriented Programming or languages that use classes, here's a simple breakdown:

1. A **class** is a template for creating objects.  An object created with a class is an **instance** of that class.
2. A class will define **data members** and **methods** that will exist on that instance.  For instance, a `Point2D` class might have data members `x` and `y`, and maybe methods like `rotate(radians: number, centerPoint?:Point2D)` to rotate it.
3. A class has a special method called a **constructor** that allows you to create an instance with specific parameters.

This is OOP abridged past the point of usefulness, but every method we have of making a new Observable is either calling the constructor, or using a function that calls the constructor under the hood.  I know, choices.

So we may as well get used to the constructor on its own, and when we use the constructor, we want to think about 2 distinct things:

2. Manipulating an Observer.
2. Setup and Teardown.

## To The Casual Observer

This is really the core concept of an Observable: an Observable takes an Observer and calls its `next`, `complete`, and `error` methods.  The parameter we pass is a callback that accepts an Observer as its param.  We're going to call that Observer `subscriber` for reasons that'll be clear in a moment.  For instance, here's an Observable that just counts 1, 2, 3, then completes. 

<RunRx>

```ts
const count123$ = new Observable<number>((subscriber) => {
  subscriber.next(1);
  subscriber.next(2);
  subscriber.next(3);
  subscriber.complete();
});

const sub = subscribe(count123$);
```
</RunRx>

If we try calling the `next` after completing or erroring, nothing will happen.

<RunRx>

```ts
const count123$ = new Observable<number>((subscriber) => {
  subscriber.next(1);
  subscriber.next(2);
  subscriber.next(3);
  subscriber.complete();
  subscriber.next(4);
});

const sub = subscribe(count123$);
```
</RunRx>

In fact, any message you try to send after `complete` or `error` will be ignored.

<RunRx>

```ts
const count123$ = new Observable<number>((subscriber) => {
  subscriber.next(1);
  subscriber.next(2);
  subscriber.next(3);
  subscriber.error('Whoopsies!');
  // None of this goes to the subscription.
  subscriber.next(4);
  subscriber.complete();
  subscriber.error('Different Whoopsies!');
});

const sub = subscribe(count123$);
```
</RunRx>

This is sometimes referred to as the "Safe Observer".  The Observer being used in this callback is not the same Observer that you passed to the `.subscribe` method.  It's a wrapper around that Observer that makes sure that it doesn't receive extra messages once the Subscription has ended, whether that's by the stream completing, erroring out, or by the subscription unsubscribing.  That's why I call it `subscriber` instead of `observer`: it reminds me that this represents the subscription more than a real Observer.

A great example of that coming in handy would be Promises.  There is an operator to coerce a Promise into an Observable (more on that later), but let's write a `fromPromise` operator for practice.  It would take in a Promise of some type T, and return an Observable of type T.

```ts
function fromPromise<T>(promise:Promise<T>){
  return new Observable((subscriber) => {
    /** TODO: Fill this in **/
  });
}
```

The Observable should stay open as long the Promise is still pending, but if it resolves, it should emit the value and complete, and if it rejects, it should error with the error.

```ts
function fromPromise<T>(promise:Promise<T>){
  return new Observable((observer) => {
    promise.then((value) => {
      observer.next(value);
      observer.complete();
    }, (err) => {
      observer.error(err);
    });
  });
}
```

We know what'll cause the Observable to complete or error.  But what happens if the subscription ends before that?  What will happen if the Promise calls methods on the subscriber that aren't valid anymore?

Nothing.  Nothing will happen.  If the subscription ends, then those methods aren't connected to anything anymore.

<RunRxFiles>

```ts
// @file main.ts

import {fromPromise} from './from-promise.ts';

// Scenario 1: 🎉 A Promise Completes

// We should see a next and a complete here
const goodPromise = Promise.resolve('Yay!');
subscribe(fromPromise(goodPromise), '🎉');

// Scenario 2: 😡 A Promise Errors
// We should see an error with 'Boo!' here.
const badPromise = Promise.reject('Boo!');
subscribe(fromPromise(badPromise), '😡');

// Scenario 3: 🤷‍♂️ We unsubscribe before the Promise finishes.
// We shouldn't see anything.
const whoCaresPromise = Promise.resolve('Who Cares?');
const subImGonnaCancel = subscribe(fromPromise(whoCaresPromise), '🤷‍♂️');

subImGonnaCancel.unsubscribe();
// Yes, the Promise resolves and calls the `next` and `complete` of the safe subscriber,
// but since the `unsubscribe` happens before the Promise resolves on the next tick,
// nothing happens.
```

```ts
// @file from-promise.ts
export function fromPromise<T>(promise:Promise<T>){
  return new Observable<T>(subscriber => {
    promise.then((val) => {
      subscriber.next(val);
      subscriber.complete();
    }, (err) => {
      subscriber.error(err);
    });
  });
}
```
</RunRxFiles>

## Putting Away Your Toys
